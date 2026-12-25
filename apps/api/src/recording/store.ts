import { generateId, type Id } from '@coderscreen/common/id';
import { assessmentSubmissionTable } from '@coderscreen/db/assessmentSubmission.db';
import {
  type RecordingEntity,
  recordingBatchTable,
  recordingTable,
} from '@coderscreen/db/recording.db';
import { and, eq, gt, inArray, isNull, lt, ne, notExists, or, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type { FinalizeParams } from './finalize';

type RecordingOwner =
  | { roomId: Id<'room'> }
  | { assessmentSubmissionId: Id<'assessmentSubmission'> };

/** The recording of a room or an attempt, created on first use. */
export async function openRecording(
  db: PostgresJsDatabase,
  organizationId: string,
  owner: RecordingOwner
): Promise<{ id: Id<'recording'>; created: boolean }> {
  const [created] = await db
    .insert(recordingTable)
    .values({
      id: generateId('recording'),
      organizationId,
      ...owner,
      startedAt: new Date().toISOString(),
    })
    .onConflictDoNothing()
    .returning({ id: recordingTable.id });
  if (created) return { id: created.id, created: true };

  const [existing] = await db
    .select({ id: recordingTable.id })
    .from(recordingTable)
    .where(
      'roomId' in owner
        ? eq(recordingTable.roomId, owner.roomId)
        : eq(recordingTable.assessmentSubmissionId, owner.assessmentSubmissionId)
    );
  return { id: existing.id, created: false };
}

/** Start the Workflow that checks the recording and gets it ready to watch. */
export async function startFinalize(
  env: Env,
  db: PostgresJsDatabase,
  params: Omit<FinalizeParams, 'run'>,
  { unlessRunning = false } = {}
): Promise<void> {
  const [recording] = await db
    .update(recordingTable)
    .set({
      status: 'finalizing',
      finalizeCount: sql`${recordingTable.finalizeCount} + 1`,
      updatedAt: new Date().toISOString(),
    })
    .where(
      and(
        eq(recordingTable.id, params.recordingId as Id<'recording'>),
        unlessRunning ? ne(recordingTable.status, 'finalizing') : undefined
      )
    )
    .returning({ run: recordingTable.finalizeCount });
  if (!recording) return;
  await env.RECORDING_FINALIZE.create({
    id: `${params.recordingId}-${recording.run}`,
    params: { ...params, run: recording.run },
  });
}

/**
 * Save a finalize run's result and drop the batches it was built from. Neither
 * happens if a newer run has started, since that one still needs the batches.
 */
export async function completeFinalize(
  db: PostgresJsDatabase,
  { recordingId, run }: FinalizeParams,
  result: Pick<RecordingEntity, 'status'> & Partial<RecordingEntity>
): Promise<void> {
  const now = new Date().toISOString();
  const id = recordingId as Id<'recording'>;
  await db.transaction(async (tx) => {
    const saved = await tx
      .update(recordingTable)
      .set({ ...result, finalizedAt: now, updatedAt: now })
      .where(and(eq(recordingTable.id, id), eq(recordingTable.finalizeCount, run)))
      .returning({ id: recordingTable.id });
    if (saved.length > 0 && result.status !== 'failed') {
      await tx.delete(recordingBatchTable).where(eq(recordingBatchTable.recordingId, id));
    }
  });
}

/** Finish the recording of an attempt that just ended, if it has one. */
export async function finishAssessmentRecording(
  env: Env,
  db: PostgresJsDatabase,
  submissionId: Id<'assessmentSubmission'>
): Promise<void> {
  const [recording] = await db
    .select({ id: recordingTable.id })
    .from(recordingTable)
    .where(eq(recordingTable.assessmentSubmissionId, submissionId));
  if (!recording) return;
  await startFinalize(
    env,
    db,
    { recordingId: recording.id, waitForLateBatches: true },
    // Two submits can race.
    { unlessRunning: true }
  );
}

// An attempt without a time limit never ends by itself. After this long without
// a change, take it that the candidate isn't coming back.
const ABANDONED_AFTER = sql`interval '7 days'`;
const KEEP_FAILED_BATCHES_MS = 30 * 24 * 60 * 60 * 1000;

/** Recordings that should have been finished by now and weren't. */
export function findStuckRecordings(db: PostgresJsDatabase) {
  const recentBatch = db
    .select({ id: recordingBatchTable.id })
    .from(recordingBatchTable)
    .where(
      and(
        eq(recordingBatchTable.recordingId, recordingTable.id),
        gt(
          recordingBatchTable.receivedMs,
          sql`extract(epoch from now() - ${ABANDONED_AFTER}) * 1000`
        )
      )
    );
  return db
    .select({ id: recordingTable.id })
    .from(recordingTable)
    .leftJoin(
      assessmentSubmissionTable,
      eq(assessmentSubmissionTable.id, recordingTable.assessmentSubmissionId)
    )
    .where(
      and(
        lt(recordingTable.updatedAt, sql`now() - interval '1 hour'`),
        or(
          eq(recordingTable.status, 'finalizing'),
          // A room finishes its own recording. An attempt relies on whoever ended it.
          and(
            eq(recordingTable.status, 'recording'),
            inArray(assessmentSubmissionTable.status, ['submitted', 'expired']),
            lt(assessmentSubmissionTable.updatedAt, sql`now() - interval '1 hour'`)
          ),
          and(
            eq(recordingTable.status, 'recording'),
            eq(assessmentSubmissionTable.status, 'in_progress'),
            isNull(assessmentSubmissionTable.expiresAt),
            lt(recordingTable.createdAt, sql`now() - ${ABANDONED_AFTER}`),
            notExists(recentBatch)
          )
        )
      )
    )
    .limit(100);
}

/** A failed recording keeps its batches for a while, so it can be looked into and retried. */
export async function deleteOldBatches(db: PostgresJsDatabase): Promise<void> {
  const finished = db
    .select({ id: recordingTable.id })
    .from(recordingTable)
    .where(inArray(recordingTable.status, ['ready', 'incomplete', 'failed']));
  await db
    .delete(recordingBatchTable)
    .where(
      and(
        inArray(recordingBatchTable.recordingId, finished),
        lt(recordingBatchTable.receivedMs, Date.now() - KEEP_FAILED_BATCHES_MS)
      )
    );
}
