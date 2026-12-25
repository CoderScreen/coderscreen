import { Hono } from 'hono';
import { runCanaries } from '@/canary';
import { useDb } from '@/db/client';
import type { AppContext } from '@/index';
import { reportError } from '@/lib/report';
import { sweepRecordings } from '@/recording/sweep';
import { appFactoryMiddleware } from '@/services/AppFactory';
import { AssessmentSubmissionService } from '@/services/AssessmentSubmission.service';

export interface FinalGradingMessage {
  submissionId: string;
}

// After this many failed tries, grading falls back to the submitted answers.
const MAX_GRADING_ATTEMPTS = 4;

// Background jobs (cron and queue) run through their own Hono app so services
// get the same context they have in requests. It is never mounted on the
// public router.
const jobsApp = new Hono<AppContext>()
  .use(appFactoryMiddleware)
  .post('/expire-assessments', async (ctx) => {
    try {
      const service = new AssessmentSubmissionService(ctx);
      await service.expireAllOverdue();
      await service.requeueStuckGrading();
    } catch (err) {
      reportError(err, { tags: { feature: 'cron', job: 'expire-assessments' } });
      return ctx.body(null, 500);
    }
    return ctx.body(null, 204);
  })
  .post('/sweep-recordings', async (ctx) => {
    try {
      return ctx.json(await sweepRecordings(ctx.env, useDb(ctx)));
    } catch (err) {
      reportError(err, { tags: { feature: 'cron', job: 'sweep-recordings' } });
      return ctx.body(null, 500);
    }
  })
  .post('/canaries', async (ctx) => {
    const failed = await runCanaries(ctx);
    return ctx.json({ failed }, failed.length > 0 ? 500 : 200);
  })
  .post('/final-grading', async (ctx) => {
    const { submissionId, giveUp } = await ctx.req.json<{
      submissionId: string;
      giveUp: boolean;
    }>();
    const service = new AssessmentSubmissionService(ctx);
    try {
      await service.finalizeGrading(submissionId as never);
    } catch (err) {
      reportError(err, { tags: { feature: 'final_grading' }, extra: { submissionId } });
      if (!giveUp) return ctx.body(null, 500);
      await service.finalizeWithoutGrading(
        submissionId as never,
        err instanceof Error ? err.message : 'Grading failed'
      );
    }
    return ctx.body(null, 204);
  });

const call = (path: string, env: Env, ctx: ExecutionContext, body?: unknown) =>
  jobsApp.fetch(
    new Request(`https://jobs.internal${path}`, {
      method: 'POST',
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    env,
    ctx
  );

// Must match the crons in wrangler.jsonc.
export const CANARY_CRON = '*/30 * * * *';
export const SWEEP_RECORDINGS_CRON = '0 4 * * *';

/** Runs the production checks; returns the names of the ones that failed. */
export async function runCanaryChecks(env: Env, ctx: ExecutionContext): Promise<string[]> {
  const res = await call('/canaries', env, ctx);
  return ((await res.json()) as { failed: string[] }).failed;
}

export async function runScheduled(cron: string, env: Env, ctx: ExecutionContext) {
  if (cron === CANARY_CRON) {
    await runCanaryChecks(env, ctx);
    return;
  }
  if (cron === SWEEP_RECORDINGS_CRON) {
    await call('/sweep-recordings', env, ctx);
    return;
  }
  await call('/expire-assessments', env, ctx);
}

export async function runQueue(batch: MessageBatch, env: Env, ctx: ExecutionContext) {
  for (const message of batch.messages as readonly Message<FinalGradingMessage>[]) {
    const giveUp = message.attempts >= MAX_GRADING_ATTEMPTS;
    const res = await call('/final-grading', env, ctx, {
      submissionId: message.body.submissionId,
      giveUp,
    });
    if (res.ok) message.ack();
    else message.retry({ delaySeconds: 30 * message.attempts });
  }
}
