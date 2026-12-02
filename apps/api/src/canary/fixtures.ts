import { assessmentTable } from '@coderscreen/db/assessment.db';
import { assessmentQuestionTable } from '@coderscreen/db/assessmentQuestion.db';
import { candidateTable } from '@coderscreen/db/candidate.db';
import { questionLibraryTable } from '@coderscreen/db/questionLibrary.db';
import { questionLibraryTestCaseTable } from '@coderscreen/db/questionLibraryTestCase.db';
import { organization, user } from '@coderscreen/db/user.db';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';

// The production checks run as their own organization so they never touch a
// customer's data. Nobody can sign in as it (the user has no password), it has
// no members to email, and every row uses a fixed id so setup is idempotent.
export const CANARY = {
  orgId: 'coderscreen-canary',
  userId: 'coderscreen-canary-user',
  email: 'canary@coderscreen.invalid',
  assessmentId: 'as_canary',
  questionId: 'ql_canary_add',
  assessmentQuestionId: 'aq_canary_add',
  candidateId: 'cand_canary',
} as const;

export const isCanaryOrg = (orgId: string) => orgId === CANARY.orgId;

/** Creates the canary org and its fixed assessment if they don't exist yet. */
export async function ensureCanaryFixtures(db: PostgresJsDatabase) {
  const now = new Date();
  await db
    .insert(user)
    .values({
      id: CANARY.userId,
      name: 'CoderScreen canary',
      email: CANARY.email,
      emailVerified: false,
      isOnboarded: true,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing();
  await db
    .insert(organization)
    .values({
      id: CANARY.orgId,
      name: 'CoderScreen canary (automated checks)',
      slug: CANARY.orgId,
      createdAt: now,
      metadata: JSON.stringify({ canary: true }),
    })
    .onConflictDoNothing();
  await db
    .insert(questionLibraryTable)
    .values({
      id: CANARY.questionId,
      organizationId: CANARY.orgId,
      createdByUserId: CANARY.userId,
      title: 'Add two numbers',
      description: { type: 'doc', content: [{ type: 'paragraph' }] },
      functionName: 'add',
      parameters: [
        { name: 'a', type: 'int' },
        { name: 'b', type: 'int' },
      ],
      returnType: 'int',
    })
    .onConflictDoNothing();
  await db
    .insert(questionLibraryTestCaseTable)
    .values([
      {
        id: 'qltc_canary_add_0',
        questionId: CANARY.questionId,
        args: [1, 2],
        expectedReturn: 3,
        position: 0,
      },
      {
        id: 'qltc_canary_add_1',
        questionId: CANARY.questionId,
        args: [40, 2],
        expectedReturn: 42,
        isHidden: true,
        position: 1,
      },
    ])
    .onConflictDoNothing();
  await db
    .insert(assessmentTable)
    .values({
      id: CANARY.assessmentId,
      organizationId: CANARY.orgId,
      createdByUserId: CANARY.userId,
      title: 'Canary',
      status: 'active',
      allowedLanguages: ['python'],
      timeLimitSeconds: 600,
    })
    .onConflictDoNothing();
  await db
    .insert(assessmentQuestionTable)
    .values({
      id: CANARY.assessmentQuestionId,
      assessmentId: CANARY.assessmentId,
      organizationId: CANARY.orgId,
      questionId: CANARY.questionId,
      position: 0,
      points: 100,
    })
    .onConflictDoNothing();
  await db
    .insert(candidateTable)
    .values({
      id: CANARY.candidateId,
      organizationId: CANARY.orgId,
      name: 'Canary',
      email: CANARY.email,
    })
    .onConflictDoNothing();
}
