import type { Context } from 'hono';
import { useDb } from '@/db/client';
import type { AppContext } from '@/index';
import { reportError } from '@/lib/report';
import { checkAiChat } from './ai';
import { checkAssessmentFlow } from './assessment';
import { CanaryFailure } from './check';
import { ensureCanaryFixtures } from './fixtures';
import { checkInterviewRoom } from './room';

const CHECKS = {
  'assessment-flow': checkAssessmentFlow,
  'interview-room': checkInterviewRoom,
  'ai-chat': checkAiChat,
} as const;

/**
 * Production checks: run the main flows end to end against real services and
 * report any failure to Sentry, grouped by check and step, so a broken flow
 * becomes one issue (and a Slack alert) before a customer runs into it.
 * Returns the names of the checks that failed.
 */
export async function runCanaries(ctx: Context<AppContext>): Promise<string[]> {
  const failed: string[] = [];
  try {
    await ensureCanaryFixtures(useDb(ctx));
  } catch (err) {
    reportError(err, {
      tags: { feature: 'canary', check: 'setup' },
      fingerprint: ['canary', 'setup'],
    });
    return Object.keys(CHECKS);
  }

  for (const [name, check] of Object.entries(CHECKS)) {
    try {
      await check(ctx);
    } catch (err) {
      failed.push(name);
      const stepName = err instanceof CanaryFailure ? err.step : 'unknown';
      reportError(err, {
        tags: { feature: 'canary', check: name, step: stepName },
        extra: err instanceof CanaryFailure ? err.details : undefined,
        fingerprint: ['canary', name, stepName],
      });
    }
  }
  return failed;
}
