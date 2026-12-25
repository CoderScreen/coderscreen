import { generateId, type Id } from '@coderscreen/common/id';
import { type RecordingEntity, recordingTable } from '@coderscreen/db/recording.db';
import type { RoomEntity } from '@coderscreen/db/room.db';
import { and, eq, lt, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type { FinalizeParams } from './finalize';

/** The room's recording, created on first use. */
export async function openRoomRecording(
  db: PostgresJsDatabase,
  room: Pick<RoomEntity, 'id' | 'organizationId'>
): Promise<{ id: Id<'recording'>; created: boolean }> {
  const [created] = await db
    .insert(recordingTable)
    .values({
      id: generateId('recording'),
      organizationId: room.organizationId,
      roomId: room.id,
      startedAt: new Date().toISOString(),
    })
    .onConflictDoNothing({ target: recordingTable.roomId })
    .returning({ id: recordingTable.id });
  if (created) return { id: created.id, created: true };

  const [existing] = await db
    .select({ id: recordingTable.id })
    .from(recordingTable)
    .where(eq(recordingTable.roomId, room.id));
  return { id: existing.id, created: false };
}

/** Start the Workflow that checks the recording and gets it ready to watch. */
export async function startFinalize(
  env: Env,
  db: PostgresJsDatabase,
  params: Omit<FinalizeParams, 'run'>
): Promise<void> {
  const [recording] = await db
    .update(recordingTable)
    .set({
      status: 'finalizing',
      finalizeCount: sql`${recordingTable.finalizeCount} + 1`,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(recordingTable.id, params.recordingId as Id<'recording'>))
    .returning({ run: recordingTable.finalizeCount });
  if (!recording) return;
  await env.RECORDING_FINALIZE.create({
    id: `${params.recordingId}-${recording.run}`,
    params: { ...params, run: recording.run },
  });
}

/** Save a finalize run's result, unless a newer run has started since. */
export async function completeFinalize(
  db: PostgresJsDatabase,
  { recordingId, run }: FinalizeParams,
  result: Pick<RecordingEntity, 'status'> & Partial<RecordingEntity>
): Promise<void> {
  const now = new Date().toISOString();
  await db
    .update(recordingTable)
    .set({ ...result, finalizedAt: now, updatedAt: now })
    .where(
      and(
        eq(recordingTable.id, recordingId as Id<'recording'>),
        eq(recordingTable.finalizeCount, run)
      )
    );
}

/** Finalizes that started over an hour ago and never finished. */
export function findStuckFinalizes(db: PostgresJsDatabase) {
  return db
    .select({ id: recordingTable.id })
    .from(recordingTable)
    .where(
      and(
        eq(recordingTable.status, 'finalizing'),
        lt(recordingTable.updatedAt, sql`now() - interval '1 hour'`)
      )
    )
    .limit(100);
}
