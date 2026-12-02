import { generateId, Id } from '@coderscreen/common/id';
import type { Parameter, TypeString } from '@coderscreen/common/types';
import { assessmentQuestionTable } from '@coderscreen/db/assessmentQuestion.db';
import { assessmentSubmissionTable } from '@coderscreen/db/assessmentSubmission.db';
import { type QuestionKind, questionLibraryTable } from '@coderscreen/db/questionLibrary.db';
import { questionLibraryTestCaseTable } from '@coderscreen/db/questionLibraryTestCase.db';
import { questionSubmissionTable } from '@coderscreen/db/questionSubmission.db';
import { and, asc, count, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { useDb } from '@/db/client';
import { AppContext } from '@/index';
import { getSession } from '@/lib/session';
import {
  jsonbValue,
  signatureChangesInvalidateTestCases,
  validateTestCaseShape,
} from '@/sandbox/validateTestCase';
import {
  CreateQuestionLibrarySchema,
  CreateQuestionLibraryTestCaseSchema,
  UpdateQuestionLibrarySchema,
  UpdateQuestionLibraryTestCaseSchema,
} from '@/schema/questionLibrary.zod';
import type { QuestionTestCaseInput } from '@/schema/questionTestCases.zod';
import { getQuestionUsage, usageFor } from '@/services/questionUsage';

export class QuestionLibraryService {
  private readonly db: PostgresJsDatabase;

  constructor(private readonly ctx: Context<AppContext>) {
    this.db = useDb(ctx);
  }

  // === Question CRUD ===

  async listQuestions() {
    const { orgId } = getSession(this.ctx);

    const questions = await this.db
      .select()
      .from(questionLibraryTable)
      .where(eq(questionLibraryTable.organizationId, orgId))
      .orderBy(desc(questionLibraryTable.createdAt));

    if (questions.length === 0) return [];

    const libraryQuestionIds = questions.map((q) => q.id);

    // Per-(submission, libraryQuestion) best non-draft score ratio, restricted to
    // completed assessment submissions. Mirrors the "best non-draft submission"
    // semantics used at assessment submit time.
    const bestPerSubmission = this.db
      .select({
        libraryQuestionId: assessmentQuestionTable.questionId,
        submissionId: questionSubmissionTable.submissionId,
        bestRatio: sql<number>`MAX(
          CASE
            WHEN ${questionSubmissionTable.maxScore} > 0
            THEN ${questionSubmissionTable.score}::float / ${questionSubmissionTable.maxScore}
            ELSE 0
          END
        )`.as('best_ratio'),
      })
      .from(questionSubmissionTable)
      .innerJoin(
        assessmentQuestionTable,
        eq(questionSubmissionTable.questionId, assessmentQuestionTable.id)
      )
      .innerJoin(
        assessmentSubmissionTable,
        eq(questionSubmissionTable.submissionId, assessmentSubmissionTable.id)
      )
      .where(
        and(
          eq(questionSubmissionTable.isDraft, false),
          inArray(assessmentQuestionTable.questionId, libraryQuestionIds),
          inArray(assessmentSubmissionTable.status, ['submitted', 'graded'])
        )
      )
      .groupBy(assessmentQuestionTable.questionId, questionSubmissionTable.submissionId)
      .as('best_per_submission');

    const statsRows = await this.db
      .select({
        libraryQuestionId: bestPerSubmission.libraryQuestionId,
        timesTaken: sql<number>`COUNT(*)::int`.as('times_taken'),
        avgScore: sql<number | null>`AVG(${bestPerSubmission.bestRatio})`.as('avg_score'),
      })
      .from(bestPerSubmission)
      .groupBy(bestPerSubmission.libraryQuestionId);

    const statsByQuestion = new Map<string, { timesTaken: number; avgScore: number | null }>();
    for (const row of statsRows) {
      statsByQuestion.set(row.libraryQuestionId, {
        timesTaken: Number(row.timesTaken),
        avgScore: row.avgScore !== null ? Number(row.avgScore) : null,
      });
    }

    return questions.map((q) => {
      const stats = statsByQuestion.get(q.id);
      return {
        ...q,
        timesTaken: stats?.timesTaken ?? 0,
        avgScore: stats?.avgScore ?? null,
      };
    });
  }

  // === Templates ===
  // Shared questions seeded with no organization. Anyone signed in can browse
  // them; using one copies it into the org so edits never touch the shared row.

  async listTemplates() {
    const templates = await this.db
      .select()
      .from(questionLibraryTable)
      .where(
        and(eq(questionLibraryTable.isPublic, true), isNull(questionLibraryTable.organizationId))
      )
      .orderBy(asc(questionLibraryTable.createdAt));

    if (templates.length === 0) return [];

    const testCases = await this.db
      .select()
      .from(questionLibraryTestCaseTable)
      .where(
        inArray(
          questionLibraryTestCaseTable.questionId,
          templates.map((t) => t.id)
        )
      )
      .orderBy(asc(questionLibraryTestCaseTable.position));

    // Hidden cases stay hidden until the template is copied into the org.
    return templates.map((t) => {
      const own = testCases.filter((tc) => tc.questionId === t.id);
      return {
        id: t.id,
        title: t.title,
        kind: t.kind,
        description: t.description,
        functionName: t.functionName,
        parameters: t.parameters,
        returnType: t.returnType,
        timeLimitSeconds: t.timeLimitSeconds,
        testCaseCount: own.length,
        hiddenTestCaseCount: own.filter((tc) => tc.isHidden).length,
        exampleTestCases: own
          .filter((tc) => !tc.isHidden)
          .map((tc) => ({ label: tc.label, args: tc.args, expectedReturn: tc.expectedReturn })),
      };
    });
  }

  /** Copies a template and its test cases into the caller's org. Pass `tx` to join a transaction. */
  async copyTemplate(
    templateId: Id<'questionLibrary'>,
    tx: Pick<PostgresJsDatabase, 'select' | 'insert'> = this.db
  ) {
    const { user, orgId } = getSession(this.ctx);

    const template = await tx
      .select()
      .from(questionLibraryTable)
      .where(
        and(
          eq(questionLibraryTable.id, templateId),
          eq(questionLibraryTable.isPublic, true),
          isNull(questionLibraryTable.organizationId)
        )
      )
      .then((r) => r[0] ?? null);
    if (!template) {
      throw new HTTPException(404, { message: 'Template not found' });
    }

    const now = new Date().toISOString();
    const copy = await tx
      .insert(questionLibraryTable)
      .values({
        id: generateId('questionLibrary'),
        createdAt: now,
        updatedAt: now,
        organizationId: orgId,
        createdByUserId: user.id,
        title: template.title,
        kind: template.kind,
        description: template.description,
        referenceAnswer: template.referenceAnswer,
        functionName: template.functionName,
        parameters: template.parameters,
        returnType: template.returnType,
        starterCode: template.starterCode,
        blankStarter: template.blankStarter,
        timeLimitSeconds: template.timeLimitSeconds,
      })
      .returning()
      .then((r) => r[0]);

    const testCases = await tx
      .select()
      .from(questionLibraryTestCaseTable)
      .where(eq(questionLibraryTestCaseTable.questionId, templateId))
      .orderBy(asc(questionLibraryTestCaseTable.position));

    if (testCases.length > 0) {
      await tx.insert(questionLibraryTestCaseTable).values(
        testCases.map((tc) => ({
          id: generateId('questionLibraryTestCase'),
          createdAt: now,
          updatedAt: now,
          questionId: copy.id,
          label: tc.label,
          args: tc.args,
          expectedReturn: jsonbValue(tc.expectedReturn),
          isHidden: tc.isHidden,
          position: tc.position,
        }))
      );
    }

    return copy;
  }

  async getQuestion(id: Id<'questionLibrary'>) {
    const { orgId } = getSession(this.ctx);

    const question = await this.db
      .select()
      .from(questionLibraryTable)
      .where(and(eq(questionLibraryTable.id, id), eq(questionLibraryTable.organizationId, orgId)))
      .then((r) => (r.length > 0 ? r[0] : null));

    if (!question) return null;

    const testCases = await this.db
      .select()
      .from(questionLibraryTestCaseTable)
      .where(eq(questionLibraryTestCaseTable.questionId, id))
      .orderBy(asc(questionLibraryTestCaseTable.position));

    const usage = await getQuestionUsage(this.db, [id]);

    return {
      ...question,
      testCases,
      usage: usageFor(usage, id),
    };
  }

  async createQuestion(values: CreateQuestionLibrarySchema) {
    const { user, orgId } = getSession(this.ctx);
    const { testCases, ...fields } = values;

    return this.db.transaction(async (tx) => {
      const question = await tx
        .insert(questionLibraryTable)
        .values({
          id: generateId('questionLibrary'),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          organizationId: orgId,
          createdByUserId: user.id,
          ...fields,
          // zod-validated; cast narrows from `string` to `TypeString` literal.
          parameters: fields.parameters as Parameter[],
          returnType: fields.returnType as TypeString,
        })
        .returning()
        .then((r) => r[0]);

      if (!testCases) return question;
      return {
        ...question,
        testCases: await replaceTestCases(tx, question.id, question, testCases),
      };
    });
  }

  async updateQuestion(id: Id<'questionLibrary'>, values: UpdateQuestionLibrarySchema) {
    const { orgId } = getSession(this.ctx);
    const { testCases, ...fields } = values;

    const current = await this.db
      .select()
      .from(questionLibraryTable)
      .where(and(eq(questionLibraryTable.id, id), eq(questionLibraryTable.organizationId, orgId)))
      .then((r) => (r.length > 0 ? r[0] : null));
    if (!current) {
      throw new HTTPException(404, { message: 'Question not found' });
    }

    const nextSignature = {
      kind: fields.kind ?? current.kind,
      functionName: fields.functionName ?? current.functionName,
      parameters: (fields.parameters ?? current.parameters) as Parameter[],
      returnType: (fields.returnType ?? current.returnType) as TypeString,
    };

    return this.db.transaction(async (tx) => {
      const savedTestCases = testCases
        ? await replaceTestCases(tx, id, nextSignature, testCases)
        : undefined;
      if (
        !testCases &&
        // Without a replacement list, cases that no longer fit the signature
        // (or a question that became written) can't be kept, so they go in
        // the same transaction.
        (nextSignature.kind === 'written' ||
          signatureChangesInvalidateTestCases(
            {
              functionName: current.functionName,
              parameters: current.parameters,
              returnType: current.returnType,
            },
            nextSignature
          ))
      ) {
        await tx
          .delete(questionLibraryTestCaseTable)
          .where(eq(questionLibraryTestCaseTable.questionId, id));
      }
      const updated = await tx
        .update(questionLibraryTable)
        .set({
          ...fields,
          // cast narrows from zod-validated string to literal types
          parameters: fields.parameters ? (fields.parameters as Parameter[]) : undefined,
          returnType: fields.returnType ? (fields.returnType as TypeString) : undefined,
          updatedAt: new Date().toISOString(),
        })
        .where(eq(questionLibraryTable.id, id))
        .returning()
        .then((r) => r[0]);
      return savedTestCases ? { ...updated, testCases: savedTestCases } : updated;
    });
  }

  async deleteQuestion(id: Id<'questionLibrary'>) {
    const { orgId } = getSession(this.ctx);

    // Deleting a library question cascades through its assessment links into
    // every candidate's answers to it, so refuse while anything depends on it.
    const activeLinks = await this.db
      .select({ count: count() })
      .from(assessmentQuestionTable)
      .where(
        and(
          eq(assessmentQuestionTable.questionId, id),
          eq(assessmentQuestionTable.organizationId, orgId),
          isNull(assessmentQuestionTable.archivedAt)
        )
      )
      .then((r) => r[0]?.count ?? 0);

    if (activeLinks > 0) {
      throw new HTTPException(409, {
        message: `This question is used in ${activeLinks} assessment${activeLinks === 1 ? '' : 's'}. Remove it from ${activeLinks === 1 ? 'that assessment' : 'those assessments'} first.`,
      });
    }

    // Archived links are fine to cascade away unless a candidate was invited
    // while the question was live; then it's history for their results.
    const takenIn = await this.db
      .select({ id: questionSubmissionTable.id })
      .from(questionSubmissionTable)
      .innerJoin(
        assessmentQuestionTable,
        eq(questionSubmissionTable.questionId, assessmentQuestionTable.id)
      )
      .where(eq(assessmentQuestionTable.questionId, id))
      .limit(1);

    if (takenIn.length > 0) {
      throw new HTTPException(409, {
        message:
          'Candidates have taken this question in past assessments, so it’s kept for their results and can’t be deleted.',
      });
    }

    return this.db
      .delete(questionLibraryTable)
      .where(and(eq(questionLibraryTable.id, id), eq(questionLibraryTable.organizationId, orgId)))
      .returning()
      .then((r) => r[0]);
  }

  // === Test Case CRUD ===

  async createTestCase(
    questionId: Id<'questionLibrary'>,
    values: CreateQuestionLibraryTestCaseSchema
  ) {
    const { orgId } = getSession(this.ctx);
    const question = await this.db
      .select()
      .from(questionLibraryTable)
      .where(
        and(eq(questionLibraryTable.id, questionId), eq(questionLibraryTable.organizationId, orgId))
      )
      .then((r) => (r.length > 0 ? r[0] : null));
    if (!question) throw new HTTPException(404, { message: 'Question not found' });
    assertCanHaveTests(question);

    validateTestCaseShape(
      { parameters: question.parameters, returnType: question.returnType },
      values.args,
      values.expectedReturn
    );

    return this.db
      .insert(questionLibraryTestCaseTable)
      .values({
        id: generateId('questionLibraryTestCase'),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        questionId,
        ...values,
        expectedReturn: jsonbValue(values.expectedReturn),
      })
      .returning()
      .then((r) => r[0]);
  }

  async updateTestCase(
    testCaseId: Id<'questionLibraryTestCase'>,
    values: UpdateQuestionLibraryTestCaseSchema
  ) {
    const { testCase: tc, question } = await this.getOwnTestCase(testCaseId);

    // If args/expectedReturn are being changed, re-validate against the parent
    // signature so the change can't accidentally invalidate the test case.
    if (values.args !== undefined || values.expectedReturn !== undefined) {
      validateTestCaseShape(
        { parameters: question.parameters, returnType: question.returnType },
        values.args ?? tc.args,
        values.expectedReturn !== undefined ? values.expectedReturn : tc.expectedReturn
      );
    }

    return this.db
      .update(questionLibraryTestCaseTable)
      .set({
        ...values,
        expectedReturn: jsonbValue(values.expectedReturn),
        updatedAt: new Date().toISOString(),
      })
      .where(eq(questionLibraryTestCaseTable.id, testCaseId))
      .returning()
      .then((r) => r[0]);
  }

  async deleteTestCase(testCaseId: Id<'questionLibraryTestCase'>) {
    await this.getOwnTestCase(testCaseId);
    return this.db
      .delete(questionLibraryTestCaseTable)
      .where(eq(questionLibraryTestCaseTable.id, testCaseId))
      .returning()
      .then((r) => r[0]);
  }

  /** A test case whose question belongs to the caller's org, or 404. Templates belong to no org, so they're never editable. */
  async getOwnTestCase(testCaseId: Id<'questionLibraryTestCase'>) {
    const { orgId } = getSession(this.ctx);
    const row = await this.db
      .select({ testCase: questionLibraryTestCaseTable, question: questionLibraryTable })
      .from(questionLibraryTestCaseTable)
      .innerJoin(
        questionLibraryTable,
        eq(questionLibraryTestCaseTable.questionId, questionLibraryTable.id)
      )
      .where(
        and(
          eq(questionLibraryTestCaseTable.id, testCaseId),
          eq(questionLibraryTable.organizationId, orgId)
        )
      )
      .then((r) => r[0] ?? null);
    if (!row) throw new HTTPException(404, { message: 'Test case not found' });
    return row;
  }
}

type Tx = Pick<PostgresJsDatabase, 'select' | 'insert' | 'update' | 'delete'>;

type TestableQuestion = {
  kind: QuestionKind;
  functionName: string;
  parameters: Parameter[];
  returnType: TypeString;
};

/** Tests call a function, so written questions and questions without one can't have any. */
export function assertCanHaveTests(question: Pick<TestableQuestion, 'kind' | 'functionName'>) {
  if (question.kind === 'written') {
    throw new HTTPException(400, {
      message: "Written questions are graded by hand and can't have test cases",
    });
  }
  if (!question.functionName) {
    throw new HTTPException(400, { message: 'Add a function name before adding test cases' });
  }
}

/**
 * Makes a question's test cases match `cases` exactly: cases with a known id
 * are updated, the rest are inserted, and any not in the list are deleted.
 * Every case is checked against `signature` first, so a bad one saves nothing.
 * Returns the saved cases in order.
 */
export async function replaceTestCases(
  tx: Tx,
  questionId: Id<'questionLibrary'>,
  signature: TestableQuestion,
  cases: QuestionTestCaseInput[]
) {
  if (cases.length > 0) assertCanHaveTests(signature);
  cases.forEach((tc, i) => {
    try {
      validateTestCaseShape(signature, tc.args, tc.expectedReturn);
    } catch (error) {
      if (error instanceof HTTPException) {
        throw new HTTPException(400, { message: `Test case ${i + 1}: ${error.message}` });
      }
      throw error;
    }
  });

  const existingIds = new Set(
    await tx
      .select({ id: questionLibraryTestCaseTable.id })
      .from(questionLibraryTestCaseTable)
      .where(eq(questionLibraryTestCaseTable.questionId, questionId))
      .then((rows) => rows.map((r) => r.id as string))
  );

  const keptIds: string[] = cases.flatMap((tc) => (tc.id && existingIds.has(tc.id) ? [tc.id] : []));
  const removedIds = [...existingIds].filter((id) => !keptIds.includes(id));
  if (removedIds.length > 0) {
    await tx
      .delete(questionLibraryTestCaseTable)
      .where(
        and(
          eq(questionLibraryTestCaseTable.questionId, questionId),
          inArray(questionLibraryTestCaseTable.id, removedIds as Id<'questionLibraryTestCase'>[])
        )
      );
  }

  const now = new Date().toISOString();
  for (const [position, tc] of cases.entries()) {
    const values = {
      label: tc.label,
      args: tc.args,
      expectedReturn: jsonbValue(tc.expectedReturn),
      isHidden: tc.isHidden,
      position,
      updatedAt: now,
    };
    if (tc.id && existingIds.has(tc.id)) {
      await tx
        .update(questionLibraryTestCaseTable)
        .set(values)
        .where(
          and(
            eq(questionLibraryTestCaseTable.id, tc.id),
            eq(questionLibraryTestCaseTable.questionId, questionId)
          )
        );
    } else {
      await tx.insert(questionLibraryTestCaseTable).values({
        id: generateId('questionLibraryTestCase'),
        createdAt: now,
        questionId,
        ...values,
      });
    }
  }

  return tx
    .select()
    .from(questionLibraryTestCaseTable)
    .where(eq(questionLibraryTestCaseTable.questionId, questionId))
    .orderBy(asc(questionLibraryTestCaseTable.position));
}
