import { createExecutionContext, createMessageBatch, env, getQueueResult } from 'cloudflare:test';
import { assessmentSubmissionTable } from '@coderscreen/db/assessmentSubmission.db';
import { eq } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import worker from '@/index';
import { addQuestion, addTestCases, createAssessment, createSubmission } from './factories';
import {
  apiClient,
  captureEmails,
  createOrg,
  db,
  minutesAgo,
  minutesFromNow,
  runCron,
  stubCodeRunner,
  type TestOrg,
} from './helpers';

/** An assessment with two 100-point questions (4 tests each) and a candidate mid-attempt. */
async function setup() {
  const org = await createOrg();
  const assessment = await createAssessment(org);
  const q1 = await addQuestion(org, assessment.id, { title: 'Two Sum', position: 0 });
  const q2 = await addQuestion(org, assessment.id, { title: 'FizzBuzz', position: 1 });
  await addTestCases(q1.questionId);
  await addTestCases(q2.questionId);
  const sub = await createSubmission(org, {
    assessmentId: assessment.id,
    status: 'in_progress',
    selectedLanguage: 'python',
    submittedAt: null,
    startedAt: minutesAgo(20),
    expiresAt: minutesFromNow(40),
  });
  const take = apiClient().assessments[':subId'].take;
  const args = { param: { subId: sub.id }, query: { token: sub.accessToken } };
  const candidate = {
    save: (questionId: string, code: string) =>
      take.save.$post({ ...args, json: { questionId: questionId as `aq_${string}`, code } }),
    submitAnswer: (questionId: string, code: string) =>
      take['submit-code'].$post({
        ...args,
        json: { questionId: questionId as `aq_${string}`, code },
      }),
    finish: () => take.submit.$post(args),
  };
  return { org, assessment, q1, q2, sub, candidate };
}

const row = (id: string) =>
  db()
    .select()
    .from(assessmentSubmissionTable)
    .where(eq(assessmentSubmissionTable.id, id as never))
    .then((r) => r[0]);

const waitUntilGraded = (id: string) =>
  vi.waitFor(
    async () => {
      const r = await row(id);
      if (!r.gradedAt) throw new Error('not graded yet');
      return r;
    },
    { timeout: 15_000, interval: 200 }
  );

const detail = async (org: TestOrg, assessmentId: string, subId: string) => {
  const res = await org.api.assessments[':id'].submissions[':subId'].$get({
    param: { id: assessmentId, subId },
  });
  return res.json() as Promise<{
    questions: {
      title: string;
      score: number | null;
      scoredFromFinalCode: boolean;
      finalCode: { score: number | null } | null;
    }[];
  }>;
};

describe('final grading', () => {
  it('grades code that was never submitted', async () => {
    stubCodeRunner();
    const { org, assessment, q1, sub, candidate } = await setup();
    await candidate.save(q1.id, 'def two_sum(): GOOD');

    expect((await candidate.finish()).status).toBe(200);
    const graded = await waitUntilGraded(sub.id);

    expect(graded).toMatchObject({ totalScore: 100, maxScore: 200, gradingError: null });
    const { questions } = await detail(org, assessment.id, sub.id);
    expect(questions[0]).toMatchObject({ score: 4, scoredFromFinalCode: true, finalCode: null });
  });

  it('keeps the best answer when the final code is worse', async () => {
    stubCodeRunner();
    const { org, assessment, q1, sub, candidate } = await setup();
    await candidate.submitAnswer(q1.id, 'def two_sum(): GOOD');
    await candidate.save(q1.id, 'def two_sum(): broke it');

    await candidate.finish();
    const graded = await waitUntilGraded(sub.id);

    expect(graded.totalScore).toBe(100);
    const { questions } = await detail(org, assessment.id, sub.id);
    expect(questions[0]).toMatchObject({
      score: 4,
      scoredFromFinalCode: false,
      finalCode: { score: 0 },
    });
  });

  it("doesn't grade code that was already submitted as is", async () => {
    const runner = stubCodeRunner();
    const { q1, sub, candidate } = await setup();
    await candidate.submitAnswer(q1.id, 'def two_sum(): GOOD');
    await candidate.save(q1.id, 'def two_sum(): GOOD');
    expect(runner).toHaveBeenCalledTimes(1);

    await candidate.finish();
    await waitUntilGraded(sub.id);

    expect(runner).toHaveBeenCalledTimes(1);
  });

  it('emails the team the final score once grading is done', async () => {
    stubCodeRunner();
    const emails = captureEmails();
    const { org, q1, sub, candidate } = await setup();
    await candidate.save(q1.id, 'def two_sum(): GOOD');

    await candidate.finish();
    await waitUntilGraded(sub.id);

    await vi.waitFor(() =>
      expect(emails.find((e) => e.type === 'assessment_submission')).toMatchObject({
        to: org.email,
        params: { score: 100, max_score: 200, ended_by: 'submitted' },
      })
    );
    expect(emails.some((e) => e.type === 'submission_confirmation')).toBe(true);
  });

  it('grades attempts that ran out of time', async () => {
    stubCodeRunner();
    const { q1, sub, candidate } = await setup();
    await candidate.save(q1.id, 'def two_sum(): GOOD');
    await db()
      .update(assessmentSubmissionTable)
      .set({ expiresAt: minutesAgo(1) })
      .where(eq(assessmentSubmissionTable.id, sub.id));

    await runCron();
    const graded = await waitUntilGraded(sub.id);

    expect(graded).toMatchObject({ status: 'expired', totalScore: 100 });
  });

  it('falls back to submitted answers when grading keeps failing', async () => {
    stubCodeRunner();
    const { q1, sub, candidate } = await setup();
    await candidate.submitAnswer(q1.id, 'def two_sum(): GOOD');
    await candidate.save(q1.id, 'def two_sum(): GOOD, then more');
    // The sandbox goes down before the attempt is graded.
    stubCodeRunner(() => {
      throw new Error('sandbox unavailable');
    });
    // End the attempt directly so only the message below grades it.
    await db()
      .update(assessmentSubmissionTable)
      .set({ status: 'submitted', submittedAt: minutesAgo(0) })
      .where(eq(assessmentSubmissionTable.id, sub.id));

    const message = (attempts: number) =>
      createMessageBatch('coderscreen-final-grading', [
        { id: `m${attempts}`, timestamp: new Date(), attempts, body: { submissionId: sub.id } },
      ]);
    const deliver = async (attempts: number) => {
      const batch = message(attempts);
      const ctx = createExecutionContext();
      // biome-ignore lint/style/noNonNullAssertion: the Worker exports a queue handler
      await worker.queue!(batch, env, ctx);
      return getQueueResult(batch, ctx);
    };

    expect((await deliver(1)).retryMessages).toHaveLength(1);
    expect((await row(sub.id)).gradedAt).toBeNull();

    expect((await deliver(4)).explicitAcks).toEqual(['m4']);
    expect(await row(sub.id)).toMatchObject({
      totalScore: 100,
      gradingError: 'sandbox unavailable',
      gradedAt: expect.any(String),
    });
  });
});
