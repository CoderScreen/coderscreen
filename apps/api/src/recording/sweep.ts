import type { Id } from '@coderscreen/common/id';
import { recordingTable } from '@coderscreen/db/recording.db';
import { RECORDINGS_ROOT } from '@coderscreen/recording';
import { inArray } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { RecordingObjects } from './objects';
import { deleteOldBatches, findStuckRecordings, startFinalize } from './store';

async function* folders(bucket: R2Bucket, prefix: string): AsyncGenerator<string[]> {
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix, delimiter: '/', cursor });
    yield page.delimitedPrefixes.map((folder) => folder.slice(prefix.length, -1));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
}

/**
 * Daily cleanup. Postgres drops a recording's row with its room or org, but R2
 * doesn't know about that: delete the files of any recording without a row.
 * Also finishes recordings that got stuck.
 */
export async function sweepRecordings(env: Env, db: PostgresJsDatabase) {
  let deleted = 0;
  for await (const orgIds of folders(env.RECORDINGS_BUCKET, RECORDINGS_ROOT)) {
    for (const orgId of orgIds) {
      for await (const ids of folders(env.RECORDINGS_BUCKET, `${RECORDINGS_ROOT}${orgId}/`)) {
        if (ids.length === 0) continue;
        const rows = await db
          .select({ id: recordingTable.id })
          .from(recordingTable)
          .where(inArray(recordingTable.id, ids as Id<'recording'>[]));
        const known = new Set<string>(rows.map((row) => row.id));
        for (const id of ids) {
          if (known.has(id)) continue;
          await new RecordingObjects(env.RECORDINGS_BUCKET, orgId, id).deleteAll();
          deleted++;
        }
      }
    }
  }

  const stuck = await findStuckRecordings(db);
  for (const { id } of stuck) await startFinalize(env, db, { recordingId: id });
  await deleteOldBatches(db);
  return { deleted, restarted: stuck.length };
}
