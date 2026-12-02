import { generateId, Id } from '@coderscreen/common/id';
import type { Parameter, TypeString } from '@coderscreen/common/types';
import { assessmentTable } from '@coderscreen/db/assessment.db';
import { assessmentQuestionTable } from '@coderscreen/db/assessmentQuestion.db';
import { assessmentSubmissionTable } from '@coderscreen/db/assessmentSubmission.db';
import { QuestionLibraryEntity, questionLibraryTable } from '@coderscreen/db/questionLibrary.db';
import {
  QuestionLibraryTestCaseEntity,
  questionLibraryTestCaseTable,
} from '@coderscreen/db/questionLibraryTestCase.db';
import { and, asc, count, eq, inArray, isNull, sql } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { useDb } from '@/db/client';
import { AppContext } from '@/index';
import { buildPaginatedResponse, PaginationQuery, paginateQuery } from '@/lib/pagination';
import { getSession } from '@/lib/session';
import {
  jsonbValue,
  signatureChangesInvalidateTestCases,
  validateTestCaseShape,
} from '@/sandbox/validateTestCase';
import {
  CreateAssessmentSchema,
  CreateQuestionSchema,
  CreateTestCaseSchema,
  UpdateAssessmentSchema,
  UpdateQuestionSchema,
  UpdateTestCaseSchema,
} from '@/schema/assessment.zod';
import { AssessmentSubmissionService } from '@/services/AssessmentSubmission.service';
import {
  assertCanHaveTests,
  QuestionLibraryService,
  replaceTestCases,
} from '@/services/QuestionLibrary.service';
import { getQuestionUsage, usageFor } from '@/services/questionUsage';

export class AssessmentService {
  private readonly db: PostgresJsDatabase;

  constructor(private readonly ctx: Context<AppContext>) {
    this.db = useDb(ctx);
  }

  // === Assessment CRUD ===

  async createAssessment(values: CreateAssessmentSchema) {
    const { user, orgId } = getSession(this.ctx);

    return this.db
      .insert(assessmentTable)
      .values({
        id: generateId('assessment'),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        organizationId: orgId,
        createdByUserId: user.id,
        ...values,
      })
      .returning()
      .then((r) => r[0]);
  }

  async getAssessment(id: Id<'assessment'>) {
    const { orgId } = getSession(this.ctx);

    return this.db
      .select()
      .from(assessmentTable)
      .where(and(eq(assessmentTable.id, id), eq(assessmentTable.organizationId, orgId)))
      .then((r) => (r.length > 0 ? r[0] : null));
  }

  async getAssessmentWithQuestions(id: Id<'assessment'>, pagination?: PaginationQuery) {
    const { orgId } = getSession(this.ctx);

    const assessment = await this.db
      .select()
      .from(assessmentTable)
      .where(and(eq(assessmentTable.id, id), eq(assessmentTable.organizationId, orgId)))
      .then((r) => (r.length > 0 ? r[0] : null));

    if (!assessment) return null;

    // Build questions query with optional pagination
    let questionsQuery = this.db
      .select({
        link: assessmentQuestionTable,
        question: questionLibraryTable,
      })
      .from(assessmentQuestionTable)
      .innerJoin(
        questionLibraryTable,
        eq(assessmentQuestionTable.questionId, questionLibraryTable.id)
      )
      .where(
        and(
          eq(assessmentQuestionTable.assessmentId, id),
          isNull(assessmentQuestionTable.archivedAt)
        )
      )
      .orderBy(asc(assessmentQuestionTable.position));

    let totalQuestions: number | undefined;

    if (pagination) {
      const { limit, offset } = paginateQuery(pagination);

      totalQuestions = await this.db
        .select({ count: count() })
        .from(assessmentQuestionTable)
        .where(
          and(
            eq(assessmentQuestionTable.assessmentId, id),
            isNull(assessmentQuestionTable.archivedAt)
          )
        )
        .then((r) => r[0]?.count ?? 0);

      questionsQuery = questionsQuery.limit(limit).offset(offset) as typeof questionsQuery;
    }

    const rows = await questionsQuery;

    // Collect all library question IDs for test case lookup
    const libraryQuestionIds = rows.map((r) => r.question.id);

    // Fetch all test cases in a single query
    const testCases: QuestionLibraryTestCaseEntity[] =
      libraryQuestionIds.length > 0
        ? await this.db
            .select()
            .from(questionLibraryTestCaseTable)
            .where(inArray(questionLibraryTestCaseTable.questionId, libraryQuestionIds))
            .orderBy(asc(questionLibraryTestCaseTable.position))
        : [];

    // Group test cases by library question ID
    const testCasesByQuestion = new Map<string, QuestionLibraryTestCaseEntity[]>();
    for (const tc of testCases) {
      const existing = testCasesByQuestion.get(tc.questionId) || [];
      existing.push(tc);
      testCasesByQuestion.set(tc.questionId, existing);
    }

    const usage = await getQuestionUsage(this.db, libraryQuestionIds);

    const questions = rows.map((r) => ({
      id: r.link.id,
      createdAt: r.link.createdAt,
      updatedAt: r.link.updatedAt,
      assessmentId: r.link.assessmentId,
      organizationId: r.link.organizationId,
      questionId: r.question.id,
      position: r.link.position,
      points: r.link.points,
      title: r.question.title,
      kind: r.question.kind,
      description: r.question.description,
      referenceAnswer: r.question.referenceAnswer,
      functionName: r.question.functionName,
      parameters: r.question.parameters,
      returnType: r.question.returnType,
      starterCode: r.question.starterCode,
      blankStarter: r.question.blankStarter,
      timeLimitSeconds: r.question.timeLimitSeconds,
      testCases: testCasesByQuestion.get(r.question.id) || [],
      usage: usageFor(usage, r.question.id),
    }));

    return {
      ...assessment,
      questions,
      ...(pagination && totalQuestions !== undefined
        ? {
            questionsPagination: {
              page: pagination.page,
              limit: pagination.limit,
              totalCount: totalQuestions,
              totalPages: Math.ceil(totalQuestions / pagination.limit),
            },
          }
        : {}),
    };
  }

  async listAssessments(pagination: PaginationQuery) {
    const { orgId } = getSession(this.ctx);
    // The counts below would show abandoned attempts as still in progress.
    await new AssessmentSubmissionService(this.ctx).expireOverdueInOrg(orgId);
    const { limit, offset } = paginateQuery(pagination);

    const [data, countResult] = await Promise.all([
      this.db
        .select()
        .from(assessmentTable)
        .where(eq(assessmentTable.organizationId, orgId))
        .orderBy(asc(assessmentTable.createdAt))
        .limit(limit)
        .offset(offset),
      this.db
        .select({ count: count() })
        .from(assessmentTable)
        .where(eq(assessmentTable.organizationId, orgId))
        .then((r) => r[0]?.count ?? 0),
    ]);

    const counts = await this.submissionCounts(data.map((a) => a.id));
    const empty = { invited: 0, inProgress: 0, needsReview: 0, reviewed: 0 };
    return buildPaginatedResponse(
      data.map((a) => ({ ...a, submissionCounts: counts.get(a.id) ?? empty })),
      countResult,
      pagination
    );
  }

  /** How many candidates sit in each review state, per assessment. Archived ones are left out. */
  private async submissionCounts(assessmentIds: Id<'assessment'>[]) {
    if (assessmentIds.length === 0) return new Map();
    const s = assessmentSubmissionTable;
    const rows = await this.db
      .select({
        assessmentId: s.assessmentId,
        invited: sql<number>`count(*) filter (where ${s.status} = 'not_started')::int`,
        inProgress: sql<number>`count(*) filter (where ${s.status} = 'in_progress')::int`,
        needsReview: sql<number>`count(*) filter (where ${s.status} in ('submitted', 'expired') and ${s.decision} is null)::int`,
        reviewed: sql<number>`count(*) filter (where ${s.decision} is not null or ${s.status} = 'graded')::int`,
      })
      .from(s)
      .where(and(inArray(s.assessmentId, assessmentIds), eq(s.isArchived, false)))
      .groupBy(s.assessmentId);
    return new Map(rows.map(({ assessmentId, ...c }) => [assessmentId, c]));
  }

  async updateAssessment(id: Id<'assessment'>, values: UpdateAssessmentSchema) {
    const { orgId } = getSession(this.ctx);

    return this.db
      .update(assessmentTable)
      .set({
        ...values,
        updatedAt: new Date().toISOString(),
      })
      .where(and(eq(assessmentTable.id, id), eq(assessmentTable.organizationId, orgId)))
      .returning()
      .then((r) => r[0]);
  }

  async deleteAssessment(id: Id<'assessment'>) {
    const { orgId } = getSession(this.ctx);

    return this.db
      .delete(assessmentTable)
      .where(and(eq(assessmentTable.id, id), eq(assessmentTable.organizationId, orgId)))
      .returning()
      .then((r) => r[0]);
  }

  async publishAssessment(id: Id<'assessment'>) {
    const { orgId } = getSession(this.ctx);

    // Validate: at least 1 question
    const rows = await this.db
      .select({
        link: assessmentQuestionTable,
        question: questionLibraryTable,
      })
      .from(assessmentQuestionTable)
      .innerJoin(
        questionLibraryTable,
        eq(assessmentQuestionTable.questionId, questionLibraryTable.id)
      )
      .where(
        and(
          eq(assessmentQuestionTable.assessmentId, id),
          eq(assessmentQuestionTable.organizationId, orgId),
          isNull(assessmentQuestionTable.archivedAt)
        )
      );

    if (rows.length === 0) {
      throw new HTTPException(400, {
        message: 'Assessment must have at least one question before publishing',
      });
    }

    // Questions without tests are graded by hand, so tests aren't required.
    return this.db
      .update(assessmentTable)
      .set({
        status: 'active',
        updatedAt: new Date().toISOString(),
      })
      .where(and(eq(assessmentTable.id, id), eq(assessmentTable.organizationId, orgId)))
      .returning()
      .then((r) => r[0]);
  }

  async archiveAssessment(id: Id<'assessment'>) {
    const { orgId } = getSession(this.ctx);

    return this.db
      .update(assessmentTable)
      .set({
        status: 'archived',
        updatedAt: new Date().toISOString(),
      })
      .where(and(eq(assessmentTable.id, id), eq(assessmentTable.organizationId, orgId)))
      .returning()
      .then((r) => r[0]);
  }

  // === Question CRUD ===

  /** 404s unless the assessment belongs to the caller's org. Candidates see questions by assessment ID alone, so every write that links one must check this. */
  private async assertOwnAssessment(assessmentId: Id<'assessment'>) {
    const { orgId } = getSession(this.ctx);
    const found = await this.db
      .select({ id: assessmentTable.id })
      .from(assessmentTable)
      .where(and(eq(assessmentTable.id, assessmentId), eq(assessmentTable.organizationId, orgId)))
      .then((r) => r.length > 0);
    if (!found) throw new HTTPException(404, { message: 'Assessment not found' });
  }

  async createQuestion(assessmentId: Id<'assessment'>, values: CreateQuestionSchema) {
    const { user, orgId } = getSession(this.ctx);
    await this.assertOwnAssessment(assessmentId);

    return this.db.transaction(async (tx) => {
      const libraryQuestion = await tx
        .insert(questionLibraryTable)
        .values({
          id: generateId('questionLibrary'),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          organizationId: orgId,
          createdByUserId: user.id,
          title: values.title,
          kind: values.kind,
          description: values.description,
          referenceAnswer: values.referenceAnswer,
          functionName: values.functionName,
          // zod-validated; cast narrows from `string` to literal types.
          parameters: values.parameters as Parameter[],
          returnType: values.returnType as TypeString,
          starterCode: values.starterCode,
          blankStarter: values.blankStarter,
          timeLimitSeconds: values.timeLimitSeconds ?? null,
        })
        .returning()
        .then((r) => r[0]);

      const savedTestCases = values.testCases
        ? await replaceTestCases(tx, libraryQuestion.id, libraryQuestion, values.testCases)
        : undefined;

      const link = await tx
        .insert(assessmentQuestionTable)
        .values({
          id: generateId('assessmentQuestion'),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          assessmentId,
          organizationId: orgId,
          questionId: libraryQuestion.id,
          position: values.position,
          points: values.points ?? 100,
        })
        .returning()
        .then((r) => r[0]);

      // Return flattened shape for API compatibility
      return {
        ...link,
        title: libraryQuestion.title,
        kind: libraryQuestion.kind,
        referenceAnswer: libraryQuestion.referenceAnswer,
        description: libraryQuestion.description,
        functionName: libraryQuestion.functionName,
        parameters: libraryQuestion.parameters,
        returnType: libraryQuestion.returnType,
        starterCode: libraryQuestion.starterCode,
        blankStarter: libraryQuestion.blankStarter,
        timeLimitSeconds: libraryQuestion.timeLimitSeconds,
        ...(savedTestCases && { testCases: savedTestCases }),
      };
    });
  }

  async linkExistingQuestion(
    assessmentId: Id<'assessment'>,
    values: {
      libraryQuestionId: Id<'questionLibrary'>;
      position: number;
      points?: number;
    }
  ) {
    const { orgId } = getSession(this.ctx);
    await this.assertOwnAssessment(assessmentId);

    // Verify library question exists and belongs to this org
    const libraryQuestion = await this.db
      .select()
      .from(questionLibraryTable)
      .where(
        and(
          eq(questionLibraryTable.id, values.libraryQuestionId),
          eq(questionLibraryTable.organizationId, orgId)
        )
      )
      .then((r) => (r.length > 0 ? r[0] : null));

    if (!libraryQuestion) {
      throw new HTTPException(404, { message: 'Library question not found' });
    }

    // Create link row
    const link = await this.db
      .insert(assessmentQuestionTable)
      .values({
        id: generateId('assessmentQuestion'),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        assessmentId,
        organizationId: orgId,
        questionId: libraryQuestion.id,
        position: values.position,
        points: values.points ?? 100,
      })
      .returning()
      .then((r) => r[0]);

    return {
      ...link,
      title: libraryQuestion.title,
      kind: libraryQuestion.kind,
      referenceAnswer: libraryQuestion.referenceAnswer,
      description: libraryQuestion.description,
      functionName: libraryQuestion.functionName,
      parameters: libraryQuestion.parameters,
      returnType: libraryQuestion.returnType,
      starterCode: libraryQuestion.starterCode,
      blankStarter: libraryQuestion.blankStarter,
      timeLimitSeconds: libraryQuestion.timeLimitSeconds,
    };
  }

  /** Copies a template into the org's library and adds the copy to the assessment, all or nothing. */
  async addTemplateQuestion(
    assessmentId: Id<'assessment'>,
    values: { templateId: Id<'questionLibrary'>; position: number; points?: number }
  ) {
    const { orgId } = getSession(this.ctx);
    await this.assertOwnAssessment(assessmentId);
    const library = new QuestionLibraryService(this.ctx);

    return this.db.transaction(async (tx) => {
      const question = await library.copyTemplate(values.templateId, tx);
      const link = await tx
        .insert(assessmentQuestionTable)
        .values({
          id: generateId('assessmentQuestion'),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          assessmentId,
          organizationId: orgId,
          questionId: question.id,
          position: values.position,
          points: values.points ?? 100,
        })
        .returning()
        .then((r) => r[0]);

      return {
        ...link,
        title: question.title,
        kind: question.kind,
        referenceAnswer: question.referenceAnswer,
        description: question.description,
        functionName: question.functionName,
        parameters: question.parameters,
        returnType: question.returnType,
        starterCode: question.starterCode,
        blankStarter: question.blankStarter,
        timeLimitSeconds: question.timeLimitSeconds,
      };
    });
  }

  async updateQuestion(questionId: Id<'assessmentQuestion'>, values: UpdateQuestionSchema) {
    const { orgId } = getSession(this.ctx);

    const link = await this.db
      .select()
      .from(assessmentQuestionTable)
      .where(
        and(
          eq(assessmentQuestionTable.id, questionId),
          eq(assessmentQuestionTable.organizationId, orgId)
        )
      )
      .then((r) => (r.length > 0 ? r[0] : null));

    if (!link) {
      throw new HTTPException(404, { message: 'Question not found' });
    }
    const libraryQuestionId = link.questionId as Id<'questionLibrary'>;

    const linkUpdates: Record<string, unknown> = {};
    if (values.position !== undefined) linkUpdates.position = values.position;
    if (values.points !== undefined) linkUpdates.points = values.points;

    const libraryUpdates: Record<string, unknown> = {};
    if (values.title !== undefined) libraryUpdates.title = values.title;
    if (values.kind !== undefined) libraryUpdates.kind = values.kind;
    if (values.description !== undefined) libraryUpdates.description = values.description;
    if (values.referenceAnswer !== undefined)
      libraryUpdates.referenceAnswer = values.referenceAnswer;
    if (values.starterCode !== undefined) libraryUpdates.starterCode = values.starterCode;
    if (values.blankStarter !== undefined) libraryUpdates.blankStarter = values.blankStarter;
    if (values.functionName !== undefined) libraryUpdates.functionName = values.functionName;
    if (values.parameters !== undefined)
      libraryUpdates.parameters = values.parameters as Parameter[];
    if (values.returnType !== undefined)
      libraryUpdates.returnType = values.returnType as TypeString;
    if (values.timeLimitSeconds !== undefined)
      libraryUpdates.timeLimitSeconds = values.timeLimitSeconds;

    // One transaction, so a save from the editor lands completely or not at all.
    return this.db.transaction(async (tx) => {
      if (Object.keys(linkUpdates).length > 0) {
        linkUpdates.updatedAt = new Date().toISOString();
        await tx
          .update(assessmentQuestionTable)
          .set(linkUpdates)
          .where(eq(assessmentQuestionTable.id, questionId));
      }

      const current = await tx
        .select()
        .from(questionLibraryTable)
        .where(eq(questionLibraryTable.id, libraryQuestionId))
        .then((r) => (r.length > 0 ? r[0] : null));
      if (!current) {
        throw new HTTPException(404, { message: 'Library question not found' });
      }

      const nextSignature = {
        kind: values.kind ?? current.kind,
        functionName: values.functionName ?? current.functionName,
        parameters: (values.parameters ?? current.parameters) as Parameter[],
        returnType: (values.returnType ?? current.returnType) as TypeString,
      };

      const savedTestCases = values.testCases
        ? await replaceTestCases(tx, libraryQuestionId, nextSignature, values.testCases)
        : undefined;
      if (
        !values.testCases &&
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
          .where(eq(questionLibraryTestCaseTable.questionId, libraryQuestionId));
      }

      let libraryQuestion: QuestionLibraryEntity = current;
      if (Object.keys(libraryUpdates).length > 0) {
        libraryUpdates.updatedAt = new Date().toISOString();
        libraryQuestion = await tx
          .update(questionLibraryTable)
          .set(libraryUpdates)
          .where(eq(questionLibraryTable.id, libraryQuestionId))
          .returning()
          .then((r) => r[0]);
      }

      const updatedLink = await tx
        .select()
        .from(assessmentQuestionTable)
        .where(eq(assessmentQuestionTable.id, questionId))
        .then((r) => r[0]);

      return {
        ...updatedLink,
        title: libraryQuestion.title,
        kind: libraryQuestion.kind,
        referenceAnswer: libraryQuestion.referenceAnswer,
        description: libraryQuestion.description,
        functionName: libraryQuestion.functionName,
        parameters: libraryQuestion.parameters,
        returnType: libraryQuestion.returnType,
        starterCode: libraryQuestion.starterCode,
        blankStarter: libraryQuestion.blankStarter,
        timeLimitSeconds: libraryQuestion.timeLimitSeconds,
        ...(savedTestCases && { testCases: savedTestCases }),
      };
    });
  }

  /**
   * Removes a question from an assessment by archiving the link. Candidates'
   * answers point at this row, so deleting it would take their work with it.
   * Archived questions drop out of the candidate view, new invites and new
   * scores; past scores are left as they were. The library question survives.
   */
  async archiveQuestion(questionId: Id<'assessmentQuestion'>) {
    const { orgId } = getSession(this.ctx);
    const now = new Date().toISOString();

    return this.db
      .update(assessmentQuestionTable)
      .set({ archivedAt: now, updatedAt: now })
      .where(
        and(
          eq(assessmentQuestionTable.id, questionId),
          eq(assessmentQuestionTable.organizationId, orgId),
          isNull(assessmentQuestionTable.archivedAt)
        )
      )
      .returning()
      .then((r) => r[0]);
  }

  async reorderQuestions(
    assessmentId: Id<'assessment'>,
    order: Array<{ id: Id<'assessmentQuestion'>; position: number }>
  ) {
    if (order.length === 0) return;

    const { orgId } = getSession(this.ctx);
    const ids = order.map((item) => item.id);

    // Build CASE expression for batch update
    const positionCase = sql`CASE ${sql.join(
      order.map(
        (item) => sql`WHEN ${assessmentQuestionTable.id} = ${item.id} THEN ${item.position}`
      ),
      sql` `
    )} END`;

    await this.db
      .update(assessmentQuestionTable)
      .set({
        position: positionCase,
        updatedAt: new Date().toISOString(),
      })
      .where(
        and(
          inArray(assessmentQuestionTable.id, ids),
          eq(assessmentQuestionTable.assessmentId, assessmentId),
          eq(assessmentQuestionTable.organizationId, orgId)
        )
      );
  }

  // === Test Case CRUD (operates on questionLibraryTestCase) ===

  /**
   * Resolves an assessmentQuestion ID to its library question ID.
   */
  private async resolveLibraryQuestionId(
    assessmentQuestionId: Id<'assessmentQuestion'>
  ): Promise<Id<'questionLibrary'>> {
    const { orgId } = getSession(this.ctx);

    const link = await this.db
      .select()
      .from(assessmentQuestionTable)
      .where(
        and(
          eq(assessmentQuestionTable.id, assessmentQuestionId),
          eq(assessmentQuestionTable.organizationId, orgId)
        )
      )
      .then((r) => (r.length > 0 ? r[0] : null));

    if (!link) {
      throw new HTTPException(404, { message: 'Question not found' });
    }

    return link.questionId as Id<'questionLibrary'>;
  }

  async createTestCase(
    assessmentQuestionId: Id<'assessmentQuestion'>,
    values: CreateTestCaseSchema
  ) {
    const libraryQuestionId = await this.resolveLibraryQuestionId(assessmentQuestionId);

    const question = await this.db
      .select()
      .from(questionLibraryTable)
      .where(eq(questionLibraryTable.id, libraryQuestionId))
      .then((r) => (r.length > 0 ? r[0] : null));
    if (!question) {
      throw new HTTPException(404, { message: 'Library question not found' });
    }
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
        questionId: libraryQuestionId,
        ...values,
        expectedReturn: jsonbValue(values.expectedReturn),
      })
      .returning()
      .then((r) => r[0]);
  }

  async updateTestCase(testCaseId: Id<'questionLibraryTestCase'>, values: UpdateTestCaseSchema) {
    const { testCase: tc, question } = await new QuestionLibraryService(this.ctx).getOwnTestCase(
      testCaseId
    );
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
    await new QuestionLibraryService(this.ctx).getOwnTestCase(testCaseId);
    return this.db
      .delete(questionLibraryTestCaseTable)
      .where(eq(questionLibraryTestCaseTable.id, testCaseId))
      .returning()
      .then((r) => r[0]);
  }
}
