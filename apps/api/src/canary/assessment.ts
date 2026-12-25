import { generateId, type Id } from '@coderscreen/common/id';
import { assessmentSubmissionTable } from '@coderscreen/db/assessmentSubmission.db';
import { and, eq, lt } from 'drizzle-orm';
import type { Context } from 'hono';
import { useDb } from '@/db/client';
import type { AppContext } from '@/index';
import { AssessmentSubmissionService } from '@/services/AssessmentSubmission.service';
import { expect, sleep, step } from './check';
import { CANARY } from './fixtures';

// Prints on purpose: debug output must never cost a candidate their score.
const CORRECT = 'def add(a: int, b: int) -> int:\n    print("adding", a, b)\n    return a + b\n';
const BROKEN = 'def add(a: int, b: int) -> int:\n    return a - b\n';

// The grading queue usually finishes within seconds; allow for a cold sandbox.
const GRADING_TIMEOUT_MS = 3 * 60 * 1000;

/**
 * Takes the canary assessment the way a candidate does: start, submit a
 * correct answer (graded in the sandbox), leave broken code in the editor,
 * submit, and wait for the grading queue. The best answer has to count.
 */
export async function checkAssessmentFlow(ctx: Context<AppContext>) {
  const db = useDb(ctx);
  const service = new AssessmentSubmissionService(ctx);
  const questionId = CANARY.assessmentQuestionId as Id<'assessmentQuestion'>;
  const submissionId = generateId('assessmentSubmission');

  // Inserted directly: inviting through the service would send an email.
  await step('invite', () =>
    db.insert(assessmentSubmissionTable).values({
      id: submissionId,
      assessmentId: CANARY.assessmentId,
      organizationId: CANARY.orgId,
      candidateId: CANARY.candidateId,
      accessToken: crypto.randomUUID(),
      status: 'not_started',
    })
  );

  await step('start', () => service.startAssessment(submissionId, { selectedLanguage: 'python' }));

  const answer = await step('submit-answer', () =>
    service.submitCode(submissionId, { questionId, code: CORRECT })
  );
  expect(
    answer.score === 2 && answer.maxScore === 2,
    'submit-answer',
    `a correct answer scored ${answer.score}/${answer.maxScore}`,
    { results: answer.visibleResults }
  );

  await step('autosave', () => service.saveCode(submissionId, { questionId, code: BROKEN }));
  await step('submit', () => service.submitAssessment(submissionId));

  const graded = await step('final-grading', async () => {
    const deadline = Date.now() + GRADING_TIMEOUT_MS;
    while (Date.now() < deadline) {
      const row = await db
        .select()
        .from(assessmentSubmissionTable)
        .where(eq(assessmentSubmissionTable.id, submissionId))
        .then((r) => r[0]);
      if (row?.gradedAt) return row;
      await sleep(3000);
    }
    throw new Error(`not graded within ${GRADING_TIMEOUT_MS / 60000} minutes`);
  });
  expect(!graded.gradingError, 'final-grading', `grading fell back: ${graded.gradingError}`);
  expect(
    graded.totalScore === 100 && graded.maxScore === 100,
    'final-grading',
    `expected 100/100 (best answer kept), got ${graded.totalScore}/${graded.maxScore}`
  );

  // Keep a day of attempts to look at when something fails.
  await db
    .delete(assessmentSubmissionTable)
    .where(
      and(
        eq(assessmentSubmissionTable.organizationId, CANARY.orgId),
        lt(assessmentSubmissionTable.createdAt, new Date(Date.now() - 86_400_000).toISOString())
      )
    );
}
