import { Id, idString } from '@coderscreen/common/id';
import * as Sentry from '@sentry/cloudflare';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { HTTPException } from 'hono/http-exception';
import { describeRoute } from 'hono-openapi';
import { validator as zValidator } from 'hono-openapi/zod';
import { z } from 'zod';
import { useDb } from '@/db/client';
import { InvalidBatchError, saveBatch } from '@/recording/assessment';
import {
  ChangeLanguageSchema,
  RecordBatchSchema,
  RunTestsSchema,
  SaveCodeSchema,
  StartAssessmentSchema,
} from '@/schema/assessment.zod';
import { AssessmentSubmissionService } from '@/services/AssessmentSubmission.service';
import { AppContext } from '../..';

async function validateToken(
  service: AssessmentSubmissionService,
  token: string,
  subId: Id<'assessmentSubmission'>
) {
  const submission = await service.getSubmissionForToken(token);
  if (!submission || submission.id !== subId) {
    throw new HTTPException(401, { message: 'Invalid token or submission' });
  }
  // Candidates aren't users, so tag the submission instead of setting a user.
  Sentry.setTag('assessmentSubmissionId', submission.id);
  Sentry.setTag('organizationId', submission.organizationId);
  return submission;
}

export const candidateAssessmentRouter = new Hono<AppContext>()
  // GET /:subId/take?token=xxx - Load assessment for candidate
  .get(
    '/:subId/take',
    describeRoute({
      description: 'Load assessment for candidate (only visible test cases)',
      responses: {
        200: { description: 'Assessment loaded' },
        401: { description: 'Invalid or expired token' },
      },
    }),
    zValidator('param', z.object({ subId: idString('assessmentSubmission') })),
    zValidator('query', z.object({ token: z.string().min(1) })),
    async (ctx) => {
      const service = new AssessmentSubmissionService(ctx);
      const { subId } = ctx.req.valid('param');
      const { token } = ctx.req.valid('query');

      const result = await service.getSubmissionByToken(token);
      if (!result || result.submission.id !== subId) {
        return ctx.json({ error: 'Invalid token or submission' }, 401);
      }

      // Check expiration after token validation
      await service.checkExpiration(subId);

      return ctx.json(result);
    }
  )
  // POST /:subId/take/start - Start assessment (set language, start timer)
  .post(
    '/:subId/take/start',
    describeRoute({
      description: 'Start an assessment (set language, start timer)',
      responses: {
        200: { description: 'Assessment started' },
        400: { description: 'Assessment already started or invalid' },
        401: { description: 'Invalid or expired token' },
      },
    }),
    zValidator('param', z.object({ subId: idString('assessmentSubmission') })),
    zValidator('query', z.object({ token: z.string().min(1) })),
    zValidator('json', StartAssessmentSchema),
    async (ctx) => {
      const service = new AssessmentSubmissionService(ctx);
      const { subId } = ctx.req.valid('param');
      const { token } = ctx.req.valid('query');
      const body = ctx.req.valid('json');

      await validateToken(service, token, subId);
      const result = await service.startAssessment(subId, body);
      return ctx.json(result);
    }
  )
  // POST /:subId/take/save - Auto-save code for a question
  .post(
    '/:subId/take/save',
    describeRoute({
      description: 'Auto-save code for a question',
      responses: {
        200: { description: 'Code saved' },
        400: { description: 'Assessment not in progress or expired' },
        401: { description: 'Invalid or expired token' },
      },
    }),
    zValidator('param', z.object({ subId: idString('assessmentSubmission') })),
    zValidator('query', z.object({ token: z.string().min(1) })),
    zValidator('json', SaveCodeSchema),
    async (ctx) => {
      const service = new AssessmentSubmissionService(ctx);
      const { subId } = ctx.req.valid('param');
      const { token } = ctx.req.valid('query');
      const body = ctx.req.valid('json');

      await validateToken(service, token, subId);

      // Check expiration before saving
      const expired = await service.checkExpiration(subId);
      if (expired) {
        throw new HTTPException(400, { message: 'Assessment has expired' });
      }

      const result = await service.saveCode(subId, body);
      return ctx.json(result);
    }
  )
  // POST /:subId/take/recording - What the candidate's tab recorded since last time
  .post(
    '/:subId/take/recording',
    describeRoute({
      description: "Store part of the attempt's recording",
      responses: {
        200: { description: 'Stored' },
        400: { description: 'Invalid recording data' },
        401: { description: 'Invalid or expired token' },
        409: { description: 'The attempt is over or is not being recorded' },
        429: { description: 'Too many requests' },
      },
    }),
    bodyLimit({ maxSize: 2 * 1024 * 1024 }),
    zValidator('param', z.object({ subId: idString('assessmentSubmission') })),
    zValidator('query', z.object({ token: z.string().min(1) })),
    zValidator('json', RecordBatchSchema),
    async (ctx) => {
      const { subId } = ctx.req.valid('param');
      const { token } = ctx.req.valid('query');
      const submission = await validateToken(new AssessmentSubmissionService(ctx), token, subId);

      const { success } = await ctx.env.API_RATE_LIMITER.limit({ key: `recording:${subId}` });
      if (!success) throw new HTTPException(429, { message: 'Too many requests' });

      try {
        const stored = await saveBatch(useDb(ctx), submission, ctx.req.valid('json'));
        if (!stored)
          throw new HTTPException(409, { message: 'This attempt is not being recorded' });
      } catch (err) {
        if (err instanceof InvalidBatchError)
          throw new HTTPException(400, { message: err.message });
        throw err;
      }
      return ctx.json({ ok: true });
    }
  )
  // POST /:subId/take/run - Run code against visible test cases
  .post(
    '/:subId/take/run',
    describeRoute({
      description: 'Run code against visible test cases for a question',
      responses: {
        200: { description: 'Test results' },
        400: { description: 'Assessment not in progress or expired' },
        401: { description: 'Invalid or expired token' },
      },
    }),
    zValidator('param', z.object({ subId: idString('assessmentSubmission') })),
    zValidator('query', z.object({ token: z.string().min(1) })),
    zValidator('json', RunTestsSchema),
    async (ctx) => {
      const service = new AssessmentSubmissionService(ctx);
      const { subId } = ctx.req.valid('param');
      const { token } = ctx.req.valid('query');
      const body = ctx.req.valid('json');

      await validateToken(service, token, subId);

      const expired = await service.checkExpiration(subId);
      if (expired) {
        throw new HTTPException(400, { message: 'Assessment has expired' });
      }

      const result = await service.runVisibleTests(subId, body);
      return ctx.json(result);
    }
  )
  // POST /:subId/take/language - Change selected language
  .post(
    '/:subId/take/language',
    describeRoute({
      description: 'Change the selected programming language',
      responses: {
        200: { description: 'Language changed' },
        400: { description: 'Assessment not in progress or language not allowed' },
        401: { description: 'Invalid or expired token' },
      },
    }),
    zValidator('param', z.object({ subId: idString('assessmentSubmission') })),
    zValidator('query', z.object({ token: z.string().min(1) })),
    zValidator('json', ChangeLanguageSchema),
    async (ctx) => {
      const service = new AssessmentSubmissionService(ctx);
      const { subId } = ctx.req.valid('param');
      const { token } = ctx.req.valid('query');
      const body = ctx.req.valid('json');

      await validateToken(service, token, subId);

      const expired = await service.checkExpiration(subId);
      if (expired) {
        throw new HTTPException(400, { message: 'Assessment has expired' });
      }

      const result = await service.changeLanguage(subId, body);
      return ctx.json(result);
    }
  )
  // POST /:subId/take/submit-code - Submit code for a question (runs ALL tests, creates submission)
  .post(
    '/:subId/take/submit-code',
    describeRoute({
      description:
        'Submit code for a question (runs all tests including hidden, stores submission)',
      responses: {
        200: { description: 'Code submitted and tested' },
        400: { description: 'Assessment not in progress or expired' },
        401: { description: 'Invalid or expired token' },
      },
    }),
    zValidator('param', z.object({ subId: idString('assessmentSubmission') })),
    zValidator('query', z.object({ token: z.string().min(1) })),
    zValidator('json', RunTestsSchema),
    async (ctx) => {
      const service = new AssessmentSubmissionService(ctx);
      const { subId } = ctx.req.valid('param');
      const { token } = ctx.req.valid('query');
      const body = ctx.req.valid('json');

      await validateToken(service, token, subId);

      const expired = await service.checkExpiration(subId);
      if (expired) {
        throw new HTTPException(400, { message: 'Assessment has expired' });
      }

      const result = await service.submitCode(subId, body);
      return ctx.json(result);
    }
  )
  // GET /:subId/take/questions/:questionId/history - Get submission history for a question
  .get(
    '/:subId/take/questions/:questionId/history',
    describeRoute({
      description: 'Get submission history for a specific question',
      responses: {
        200: { description: 'Submission history' },
        401: { description: 'Invalid or expired token' },
      },
    }),
    zValidator(
      'param',
      z.object({
        subId: idString('assessmentSubmission'),
        questionId: idString('assessmentQuestion'),
      })
    ),
    zValidator('query', z.object({ token: z.string().min(1) })),
    async (ctx) => {
      const service = new AssessmentSubmissionService(ctx);
      const { subId, questionId } = ctx.req.valid('param');
      const { token } = ctx.req.valid('query');

      await validateToken(service, token, subId);

      const result = await service.getSubmissionHistory(subId, questionId);
      return ctx.json(result);
    }
  )
  // POST /:subId/take/submit - Submit the assessment
  .post(
    '/:subId/take/submit',
    describeRoute({
      description: 'Submit the assessment (calculates final score from best submissions)',
      responses: {
        200: { description: 'Assessment submitted' },
        400: { description: 'Assessment not in progress or expired' },
        401: { description: 'Invalid or expired token' },
      },
    }),
    zValidator('param', z.object({ subId: idString('assessmentSubmission') })),
    zValidator('query', z.object({ token: z.string().min(1) })),
    async (ctx) => {
      const service = new AssessmentSubmissionService(ctx);
      const { subId } = ctx.req.valid('param');
      const { token } = ctx.req.valid('query');

      await validateToken(service, token, subId);

      const expired = await service.checkExpiration(subId);
      if (expired) {
        throw new HTTPException(400, { message: 'Assessment has expired' });
      }

      const result = await service.submitAssessment(subId);
      return ctx.json(result);
    }
  );
