import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from 'cloudflare:workers';
import type { Id } from '@coderscreen/common/id';
import { assessmentSubmissionTable } from '@coderscreen/db/assessmentSubmission.db';
import { recordingTable } from '@coderscreen/db/recording.db';
import { analyzeRecording } from '@coderscreen/recording';
import { eq } from 'drizzle-orm';
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { reportError } from '@/lib/report';
import { assessmentAnalyzers, roomAnalyzers } from './analyzers';
import { attemptEnd, buildFromBatches, LATE_BATCH_MS, loadAttempt } from './assessment';
import { RecordingObjects } from './objects';
import { completeFinalize } from './store';

export interface FinalizeParams {
  recordingId: string;
  run: number;
  /** Fingerprint of each stream's live state when the last record was taken. */
  fingerprints?: Record<string, string>;
  /** Give an attempt's last batches time to arrive before building it. */
  waitForLateBatches?: boolean;
}

async function withDb<T>(env: Env, fn: (db: PostgresJsDatabase) => Promise<T>): Promise<T> {
  const client = postgres(env.HYPERDRIVE?.connectionString ?? env.INFISCAL_DATABASE_URL, {
    max: 1,
    fetch_types: false,
  });
  try {
    return await fn(drizzle(client));
  } finally {
    await client.end({ timeout: 5 });
  }
}

const iso = (ms: number) => (ms > 0 ? new Date(ms).toISOString() : null);

/**
 * Replays a recording from R2, checks it against what was saved without it,
 * and stores its summary and timeline. A room's recording must end on exactly
 * the live document; an attempt's must contain the code autosave kept for each
 * question. One that doesn't check out is kept but marked `incomplete`, with
 * the reasons.
 */
export async function finalizeRecording(env: Env, params: FinalizeParams): Promise<void> {
  await withDb(env, async (db) => {
    const [recording] = await db
      .select({
        orgId: recordingTable.organizationId,
        problems: recordingTable.problems,
        submission: assessmentSubmissionTable,
      })
      .from(recordingTable)
      .leftJoin(
        assessmentSubmissionTable,
        eq(assessmentSubmissionTable.id, recordingTable.assessmentSubmissionId)
      )
      .where(eq(recordingTable.id, params.recordingId as Id<'recording'>));
    // Deleted in the meantime.
    if (!recording) return;

    const objects = new RecordingObjects(
      env.RECORDINGS_BUCKET,
      recording.orgId,
      params.recordingId
    );
    const problems: Array<{ type: string }> = [];
    let analyzers = roomAnalyzers();
    if (recording.submission) {
      const { actor, savedCode } = await loadAttempt(db, recording.submission);
      const missing = await buildFromBatches(db, objects, recording.submission, actor);
      // Built before, so an earlier run is the one that knows what's missing.
      const known = (recording.problems ?? []) as Array<{ type: string }>;
      problems.push(...(missing ?? known.filter((p) => p.type === 'missing_batches')));
      analyzers = assessmentAnalyzers(savedCode, attemptEnd(recording.submission), problems);
    }

    const streams = await objects.listStreams();
    const { index, summary, issues, fingerprints } = await analyzeRecording({
      streams,
      source: objects,
      analyzers,
    });
    problems.push(...issues);
    for (const [stream, expected] of Object.entries(params.fingerprints ?? {})) {
      if (fingerprints[stream] !== expected) {
        problems.push({ type: 'final_state_mismatch', stream } as { type: string });
      }
    }

    await objects.putIndex({ recordingId: params.recordingId, ...index });
    await completeFinalize(db, params, {
      status: problems.length > 0 ? 'incomplete' : 'ready',
      streams: streams.map((s) => ({ ...s, finalHash: fingerprints[s.name] })),
      summary,
      problems: problems.length > 0 ? problems : null,
      startedAt: iso(index.startedAt),
      endedAt: iso(index.endedAt),
      activeMs: index.activeMs,
    });

    if (problems.length > 0) {
      reportError(new Error('Recording is incomplete'), {
        level: 'warning',
        tags: { feature: 'recording', recordingId: params.recordingId },
        extra: { problems: problems.slice(0, 20) },
        fingerprint: ['recording-incomplete', problems[0].type],
      });
    }
  });
}

export class RecordingFinalizeWorkflow extends WorkflowEntrypoint<Env, FinalizeParams> {
  async run(event: Readonly<WorkflowEvent<FinalizeParams>>, step: WorkflowStep) {
    const params = event.payload;
    if (params.waitForLateBatches) {
      await step.sleep('wait for late batches', LATE_BATCH_MS + 15_000);
    }
    try {
      await step.do(
        'finalize',
        { retries: { limit: 5, delay: '10 seconds', backoff: 'exponential' } },
        () => finalizeRecording(this.env, params)
      );
    } catch (err) {
      await step.do('mark failed', () =>
        withDb(this.env, (db) =>
          completeFinalize(db, params, {
            status: 'failed',
            problems: [{ type: 'finalize_failed', message: String(err) }],
          })
        )
      );
      throw err;
    }
  }
}
