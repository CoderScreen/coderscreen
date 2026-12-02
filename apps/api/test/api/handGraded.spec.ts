import { assessmentSubmissionTable } from '@coderscreen/db/assessmentSubmission.db';
import { questionSubmissionTable } from '@coderscreen/db/questionSubmission.db';
import { and, eq } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import { addQuestion, addTestCases, createAssessment, createSubmission } from './factories';
import {
  apiClient,
  captureEmails,
  createOrg,
  db,
  minutesAgo,
  minutesFromNow,
  stubCodeRunner,
  type TestOrg,
} from './helpers';

// Written questions, and code questions with no tests, are scored by a
// reviewer instead of the sandbox.

const REFERENCE = 'The event loop takes callbacks off the queue once the stack is empty.';

/**
 * An assessment with a written question (100 pts), a code question with no
 * tests (100 pts), and a tested code question (100 pts), plus a candidate
 * mid-attempt.
 */
async function setup(opts: { selectedLanguage?: 'python' | null } = {}) {
  const org = await createOrg();
  const assessment = await createAssessment(org, { status: 'active' });
  const written = await addQuestion(org, assessment.id, {
    title: 'Explain the event loop',
    position: 0,
    question: { kind: 'written', referenceAnswer: REFERENCE },
  });
  const untested = await addQuestion(org, assessment.id, {
    title: 'Write a Laravel route',
    position: 1,
    question: { functionName: '' },
  });
  const tested = await addQuestion(org, assessment.id, { title: 'Two Sum', position: 2 });
  await addTestCases(tested.questionId);
  const sub = await createSubmission(org, {
    assessmentId: assessment.id,
    status: 'in_progress',
    selectedLanguage: opts.selectedLanguage === undefined ? 'python' : opts.selectedLanguage,
    submittedAt: null,
    startedAt: minutesAgo(10),
    expiresAt: minutesFromNow(50),
  });
  const take = apiClient().assessments[':subId'].take;
  const args = { param: { subId: sub.id }, query: { token: sub.accessToken } };
  const candidate = {
    load: async () => (await take.$get(args)).json(),
    save: (questionId: string, code: string) =>
      take.save.$post({ ...args, json: { questionId: questionId as `aq_${string}`, code } }),
    run: (questionId: string, code: string) =>
      take.run.$post({ ...args, json: { questionId: questionId as `aq_${string}`, code } }),
    submitAnswer: (questionId: string, code: string) =>
      take['submit-code'].$post({
        ...args,
        json: { questionId: questionId as `aq_${string}`, code },
      }),
    finish: () => take.submit.$post(args),
  };
  return { org, assessment, written, untested, tested, sub, candidate };
}

const attempt = (id: string) =>
  db()
    .select()
    .from(assessmentSubmissionTable)
    .where(eq(assessmentSubmissionTable.id, id as never))
    .then((r) => r[0]);

const waitUntilGraded = (id: string) =>
  vi.waitFor(
    async () => {
      const r = await attempt(id);
      if (!r.gradedAt) throw new Error('not graded yet');
      return r;
    },
    { timeout: 15_000, interval: 200 }
  );

interface DetailQuestion {
  assessmentQuestionId: string;
  title: string;
  kind: string;
  gradedBy: 'hand' | 'tests';
  referenceAnswer: string | null;
  awaitingGrade: boolean;
  questionSubmissionId: string | null;
  code: string;
  score: number | null;
  maxScore: number | null;
}

const detail = async (org: TestOrg, assessmentId: string, subId: string) =>
  (await (
    await org.api.assessments[':id'].submissions[':subId'].$get({
      param: { id: assessmentId, subId },
    })
  ).json()) as unknown as {
    totalScore: number;
    maxScore: number;
    awaitingGradeCount: number;
    questions: DetailQuestion[];
  };

describe('hand-graded questions', () => {
  it("publish without tests; a written question can't get any", async () => {
    const org = await createOrg();
    const assessment = await createAssessment(org, { status: 'draft' });
    const written = await addQuestion(org, assessment.id, { question: { kind: 'written' } });
    await addQuestion(org, assessment.id, { position: 1 });

    const publish = await org.api.assessments[':id'].publish.$post({
      param: { id: assessment.id },
    });
    expect(publish.status).toBe(200);

    const addTest = await org.api.questions[':id']['test-cases'].$post({
      param: { id: written.questionId },
      json: { args: [], expectedReturn: 1 },
    });
    expect(addTest.status).toBe(400);
  });

  it('tells the candidate which questions are graded by hand, without the reference answer', async () => {
    const { candidate, written, untested, tested } = await setup();

    const body = await candidate.load();
    if (!('assessment' in body)) throw new Error('assessment did not load');
    const byId = new Map(body.assessment.questions.map((q) => [q.id, q]));

    expect(byId.get(written.id)).toMatchObject({ kind: 'written', gradedBy: 'hand' });
    expect(byId.get(untested.id)).toMatchObject({ kind: 'code', gradedBy: 'hand' });
    expect(byId.get(tested.id)).toMatchObject({ kind: 'code', gradedBy: 'tests' });
    expect(JSON.stringify(body)).not.toContain(REFERENCE);
  });

  it('has nothing to run or submit for hand-graded questions', async () => {
    stubCodeRunner();
    const { candidate, written, untested } = await setup();

    const results = await Promise.all([
      candidate.run(untested.id, 'Route::get(...)'),
      candidate.submitAnswer(untested.id, 'Route::get(...)'),
      candidate.submitAnswer(written.id, 'An answer'),
    ]);

    expect(results.map((r) => r.status)).toEqual([400, 400, 400]);
  });

  it('keeps answers for the team to score, and leaves blank ones out', async () => {
    stubCodeRunner();
    const { org, assessment, written, tested, sub, candidate } = await setup();
    await candidate.save(written.id, 'It runs callbacks when the stack is empty.');
    await candidate.save(tested.id, 'def two_sum(): GOOD');

    await candidate.finish();
    const graded = await waitUntilGraded(sub.id);

    // Only the tested question has a score so far.
    expect(graded).toMatchObject({ totalScore: 100, maxScore: 300 });
    const body = await detail(org, assessment.id, sub.id);
    expect(body.awaitingGradeCount).toBe(1);
    const [w, u, t] = body.questions;
    expect(w).toMatchObject({
      gradedBy: 'hand',
      kind: 'written',
      awaitingGrade: true,
      referenceAnswer: REFERENCE,
      code: 'It runs callbacks when the stack is empty.',
      score: null,
      maxScore: 100,
    });
    expect(u).toMatchObject({ gradedBy: 'hand', awaitingGrade: false, questionSubmissionId: null });
    expect(t).toMatchObject({ gradedBy: 'tests', score: 4 });

    const list = (await (
      await org.api.assessments[':id'].submissions.$get({ param: { id: assessment.id } })
    ).json()) as unknown as { id: string; awaitingGradeCount: number }[];
    expect(list.find((s) => s.id === sub.id)?.awaitingGradeCount).toBe(1);
  });

  it('counts the score a reviewer gives, out of the question points', async () => {
    stubCodeRunner();
    const { org, assessment, written, untested, sub, candidate } = await setup();
    await candidate.save(written.id, 'Callbacks run when the stack is empty.');
    await candidate.save(untested.id, "Route::get('/', fn () => 'hi');");
    await candidate.finish();
    await waitUntilGraded(sub.id);
    const before = await detail(org, assessment.id, sub.id);
    const [w, u] = before.questions;

    const tooHigh = await org.api.assessments[':id'].submissions[':subId'].grade.$post({
      param: { id: assessment.id, subId: sub.id },
      json: {
        questionScores: [{ questionSubmissionId: w.questionSubmissionId as never, score: 101 }],
      },
    });
    expect(tooHigh.status).toBe(400);

    const res = await org.api.assessments[':id'].submissions[':subId'].grade.$post({
      param: { id: assessment.id, subId: sub.id },
      json: {
        questionScores: [
          { questionSubmissionId: w.questionSubmissionId as never, score: 80 },
          { questionSubmissionId: u.questionSubmissionId as never, score: 50 },
        ],
      },
    });
    expect(res.status).toBe(200);

    const after = await detail(org, assessment.id, sub.id);
    expect(after).toMatchObject({ totalScore: 130, maxScore: 300, awaitingGradeCount: 0 });
  });

  it('starts an all-written assessment without picking a language', async () => {
    const org = await createOrg();
    const assessment = await createAssessment(org, { status: 'active' });
    await addQuestion(org, assessment.id, { question: { kind: 'written' } });
    const sub = await createSubmission(org, {
      assessmentId: assessment.id,
      status: 'not_started',
      startedAt: null,
      submittedAt: null,
    });
    const start = (json: { selectedLanguage?: 'python' }) =>
      apiClient().assessments[':subId'].take.start.$post({
        param: { subId: sub.id },
        query: { token: sub.accessToken },
        json,
      });

    expect((await start({})).status).toBe(200);
    expect((await attempt(sub.id)).selectedLanguage).toBeNull();
  });

  it('still needs a language when any question is code', async () => {
    const { org, assessment } = await setup();
    const sub = await createSubmission(org, {
      assessmentId: assessment.id,
      status: 'not_started',
      startedAt: null,
      submittedAt: null,
    });

    const res = await apiClient().assessments[':subId'].take.start.$post({
      param: { subId: sub.id },
      query: { token: sub.accessToken },
      json: {},
    });

    expect(res.status).toBe(400);
  });

  it('grades written answers even when no language was picked', async () => {
    const org = await createOrg();
    const assessment = await createAssessment(org, { status: 'active' });
    const written = await addQuestion(org, assessment.id, { question: { kind: 'written' } });
    const sub = await createSubmission(org, {
      assessmentId: assessment.id,
      status: 'in_progress',
      selectedLanguage: null,
      submittedAt: null,
      startedAt: minutesAgo(5),
      expiresAt: minutesFromNow(30),
    });
    const take = apiClient().assessments[':subId'].take;
    const args = { param: { subId: sub.id }, query: { token: sub.accessToken } };
    await take.save.$post({
      ...args,
      json: { questionId: written.id as `aq_${string}`, code: 'Hi' },
    });

    await take.submit.$post(args);
    await waitUntilGraded(sub.id);

    const rows = await db()
      .select()
      .from(questionSubmissionTable)
      .where(
        and(
          eq(questionSubmissionTable.submissionId, sub.id),
          eq(questionSubmissionTable.handGraded, true)
        )
      );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ code: 'Hi', language: null, score: null, maxScore: 100 });
  });

  it('tells the team how many answers still need a score', async () => {
    stubCodeRunner();
    const emails = captureEmails();
    const { written, sub, candidate } = await setup();
    await candidate.save(written.id, 'An answer');

    await candidate.finish();
    await waitUntilGraded(sub.id);

    await vi.waitFor(() =>
      expect(emails.find((e) => e.type === 'assessment_submission')).toMatchObject({
        params: { awaiting_grade_count: 1 },
      })
    );
  });
});
