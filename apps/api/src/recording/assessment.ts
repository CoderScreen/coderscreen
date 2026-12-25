import type { Id } from '@coderscreen/common/id';
import {
  type AssessmentSubmissionEntity,
  assessmentSubmissionTable,
} from '@coderscreen/db/assessmentSubmission.db';
import { candidateTable } from '@coderscreen/db/candidate.db';
import { questionSubmissionTable } from '@coderscreen/db/questionSubmission.db';
import { recordingBatchTable, recordingTable } from '@coderscreen/db/recording.db';
import {
  type Actor,
  eventsKind,
  type KnownEvent,
  SegmentBuilder,
  type StreamKind,
  type Trust,
} from '@coderscreen/recording';
import { editorTextsKind } from '@coderscreen/recording/editor-texts';
import { and, count, eq, inArray, isNull, ne, notLike, sum } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type { RecordBatchSchema } from '@/schema/assessment.zod';
import { type MissingBatches, planBatches, readBatches, untangleTabs } from './batches';
import type { RecordingObjects } from './objects';

const STREAMS: Record<string, { kind: StreamKind; trust: Trust }> = {
  editor: { kind: editorTextsKind, trust: 'client' },
  events: { kind: eventsKind, trust: 'client' },
  server: { kind: eventsKind, trust: 'server' },
};

// What the page may report. Runs and submits come from the server instead.
const CLIENT_EVENTS = ['join', 'paste', 'blur', 'focus', 'question', 'language', 'reset'];
const MAX_EVENT_LENGTH = 2000;

// About eight hours of constant typing, and a limit on what one link can make
// us store.
const MAX_BATCHES = 6000;
const MAX_CHARS = 20_000_000;

// Browser tabs use a UUID, so they can't pass for the server.
const SERVER_WRITER = 'server-';

/** A tab's last edits can arrive just after the attempt ends. */
export const LATE_BATCH_MS = 60 * 1000;

export class InvalidBatchError extends Error {}

type Attempt = Pick<AssessmentSubmissionEntity, 'startedAt' | 'submittedAt' | 'expiresAt'>;

/** When the attempt ended or will end, if it has a time limit. */
export const attemptEnd = ({ submittedAt, expiresAt }: Attempt): number | null => {
  const end = submittedAt ?? expiresAt;
  return end ? Date.parse(end) : null;
};

const isOpen = (attempt: Attempt) => {
  const end = attemptEnd(attempt);
  return attempt.startedAt !== null && (end === null || Date.now() <= end + LATE_BATCH_MS);
};

/**
 * The attempt's recording while it still takes data. There is one if the
 * candidate agreed to it when they started.
 */
const openRecording = (db: PostgresJsDatabase, submissionId: Id<'assessmentSubmission'>) =>
  db
    .select({ id: recordingTable.id })
    .from(recordingTable)
    .where(
      and(
        eq(recordingTable.assessmentSubmissionId, submissionId),
        // Late batches arrive while it's waiting to be finalized. Once it has
        // been, it can't grow: building it again would only use what's new.
        inArray(recordingTable.status, ['recording', 'finalizing']),
        isNull(recordingTable.finalizedAt)
      )
    );

function parseRecord(stream: 'editor' | 'events', data: unknown): unknown {
  try {
    const { kind } = STREAMS[stream];
    const { type, payload } = kind.encodeRecord(data);
    // Decoding is what checks every field.
    const record = kind.decodeRecord(type, payload);
    if (stream === 'events') {
      if (!CLIENT_EVENTS.includes((record as KnownEvent).type)) throw new Error('Unknown event');
      if (payload.byteLength > MAX_EVENT_LENGTH) throw new Error('Event too large');
    }
    return record;
  } catch (err) {
    throw new InvalidBatchError(err instanceof Error ? err.message : 'Invalid record');
  }
}

/** Store what a candidate's tab recorded. False means to stop sending. */
export async function saveBatch(
  db: PostgresJsDatabase,
  submission: AssessmentSubmissionEntity,
  { writerId, seq, sentAt, records }: RecordBatchSchema
): Promise<boolean> {
  const receivedMs = Date.now();
  if (!isOpen(submission)) return false;
  const parsed = records.map(({ t, stream, data }) => ({
    t,
    stream,
    data: parseRecord(stream, data),
  }));

  const chars = JSON.stringify(parsed).length;

  return db.transaction(async (tx) => {
    // Locked, so batches sent at the same moment can't all fit under the limit.
    const [recording] = await openRecording(tx, submission.id).for('update');
    if (!recording) return false;
    const [stored] = await tx
      .select({ batches: count(), chars: sum(recordingBatchTable.chars).mapWith(Number) })
      .from(recordingBatchTable)
      .where(
        and(
          eq(recordingBatchTable.recordingId, recording.id),
          notLike(recordingBatchTable.writerId, `${SERVER_WRITER}%`)
        )
      );
    if (stored.batches >= MAX_BATCHES || (stored.chars ?? 0) + chars > MAX_CHARS) return false;

    await tx
      .insert(recordingBatchTable)
      .values({
        recordingId: recording.id,
        writerId,
        seq,
        records: parsed,
        firstMs: parsed[0].t,
        chars,
        sentMs: sentAt,
        receivedMs,
      })
      .onConflictDoNothing();
    return true;
  });
}

/**
 * Note something the server saw the candidate do. A test run is noted when it
 * starts, because it can outlast the attempt; `updateServerEvent` adds the
 * result. Returns the event's id, or null if the attempt isn't recorded.
 */
export async function recordServerEvent(
  db: PostgresJsDatabase,
  submissionId: Id<'assessmentSubmission'>,
  event: KnownEvent
): Promise<number | null> {
  const [attempt] = await db
    .select()
    .from(assessmentSubmissionTable)
    .where(eq(assessmentSubmissionTable.id, submissionId));
  const [recording] = await openRecording(db, submissionId);
  if (!recording || !attempt || !isOpen(attempt)) return null;
  const now = Date.now();
  const [row] = await db
    .insert(recordingBatchTable)
    .values({
      recordingId: recording.id,
      writerId: `${SERVER_WRITER}${crypto.randomUUID()}`,
      seq: 0,
      records: [{ t: now, stream: 'server', data: event }],
      firstMs: now,
      chars: 0,
      sentMs: now,
      receivedMs: now,
    })
    .returning({ id: recordingBatchTable.id });
  return row.id;
}

/** Does nothing if the recording has been built in the meantime. */
export async function updateServerEvent(
  db: PostgresJsDatabase,
  id: number,
  event: KnownEvent
): Promise<void> {
  const [row] = await db
    .select({ t: recordingBatchTable.firstMs })
    .from(recordingBatchTable)
    .where(eq(recordingBatchTable.id, id));
  if (!row) return;
  await db
    .update(recordingBatchTable)
    .set({ records: [{ t: row.t, stream: 'server', data: event }] })
    .where(eq(recordingBatchTable.id, id));
}

/** Who took the attempt, and the code saved for each question by the usual autosave. */
export async function loadAttempt(db: PostgresJsDatabase, submission: AssessmentSubmissionEntity) {
  const [candidate] = await db
    .select({ name: candidateTable.name })
    .from(candidateTable)
    .where(eq(candidateTable.id, submission.candidateId as Id<'candidate'>));
  const drafts = await db
    .select({ questionId: questionSubmissionTable.questionId, code: questionSubmissionTable.code })
    .from(questionSubmissionTable)
    .where(
      and(
        eq(questionSubmissionTable.submissionId, submission.id),
        eq(questionSubmissionTable.isDraft, true),
        ne(questionSubmissionTable.code, '')
      )
    );
  const actor: Actor = {
    id: submission.candidateId,
    kind: 'human',
    role: 'candidate',
    ...(candidate ? { name: candidate.name } : {}),
  };
  return { actor, savedCode: new Map<string, string>(drafts.map((d) => [d.questionId, d.code])) };
}

/**
 * Build the attempt's segments from its batches, always from the start, so
 * running it again gives the same files. Returns the batches that never
 * arrived, or null if there are none to build from (any more).
 */
export async function buildFromBatches(
  db: PostgresJsDatabase,
  objects: RecordingObjects,
  submission: AssessmentSubmissionEntity,
  actor: Actor
): Promise<MissingBatches[] | null> {
  const startedAt = submission.startedAt ? Date.parse(submission.startedAt) : 0;
  const { batches, missing } = await planBatches(db, objects.recordingId, startedAt);
  if (batches.length === 0) return null;

  const builders = new Map<string, SegmentBuilder>();
  const tabs = new Map<string, number>();
  const untangle = untangleTabs();
  for await (const entry of readBatches(db, batches)) {
    const { kind, trust } = STREAMS[entry.stream];
    let builder = builders.get(entry.stream);
    if (!builder) {
      const snapshot = kind.encodeSnapshot(kind.create());
      builder = new SegmentBuilder({ kind, stream: entry.stream, trust, snapshot });
      builders.set(entry.stream, builder);
    }

    let data = entry.data;
    if (entry.stream === 'editor') {
      data = untangle(entry);
    } else if (entry.stream === 'events') {
      // Which tab it was, so leaving one while using another isn't leaving.
      const tab = tabs.get(entry.writerId) ?? tabs.size + 1;
      tabs.set(entry.writerId, tab);
      data = { ...(entry.data as KnownEvent), tab };
    }
    const segment = await builder.add({ t: entry.t, actor, ...kind.encodeRecord(data) });
    if (segment) await objects.putSegment(segment);
  }
  for (const builder of builders.values()) {
    const segment = await builder.end();
    if (segment) await objects.putSegment(segment);
  }
  return missing;
}
