import type { Id } from '@coderscreen/common/id';
import { type RecordingBatchRecord, recordingBatchTable } from '@coderscreen/db/recording.db';
import { type EditorTextRecord, editorTextsKind } from '@coderscreen/recording/editor-texts';
import { asc, eq, inArray } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';

// Two batches from one tab whose delivery took this much longer or shorter
// mean its clock was changed, not that the network was slow.
const CLOCK_CHANGE_MS = 60 * 1000;

// Batches read from the database at a time.
const PAGE_CHARS = 1_000_000;
const PAGE_ROWS = 100;

type BatchInfo = Omit<typeof recordingBatchTable.$inferSelect, 'recordingId' | 'records'>;
type PlannedBatch = BatchInfo & {
  /** Added to the writer's times to get ours. */
  skew: number;
  /** When its first record happened, on our clock. */
  startMs: number;
};

export interface MissingBatches {
  type: 'missing_batches';
  writerId: string;
  from: number;
  to: number;
}

export type AttemptEntry = RecordingBatchRecord & { writerId: string };

/**
 * How far off a tab's clock is. Every batch gives an estimate that is too high
 * by however long it took to arrive, so the lowest one is the best. Using one
 * value for the whole tab also keeps the time between its records exact.
 */
function planWriter(batches: BatchInfo[], startedAt: number): PlannedBatch[] {
  const planned: PlannedBatch[] = [];
  let group: BatchInfo[] = [];
  let skew = Number.POSITIVE_INFINITY;
  let startMs = startedAt;
  const endGroup = () => {
    for (const batch of group) {
      startMs = Math.max(startMs, batch.firstMs + skew);
      planned.push({ ...batch, skew, startMs });
    }
    group = [];
    skew = Number.POSITIVE_INFINITY;
  };
  for (const batch of batches) {
    const estimate = batch.receivedMs - batch.sentMs;
    if (group.length > 0 && Math.abs(estimate - skew) > CLOCK_CHANGE_MS) endGroup();
    group.push(batch);
    skew = Math.min(skew, estimate);
  }
  endGroup();
  return planned;
}

/** Work out the order to read an attempt's batches in, and which never arrived. */
export async function planBatches(
  db: PostgresJsDatabase,
  recordingId: string,
  startedAt: number
): Promise<{ batches: PlannedBatch[]; missing: MissingBatches[] }> {
  const { id, writerId, seq, firstMs, chars, sentMs, receivedMs } = recordingBatchTable;
  const rows = await db
    .select({ id, writerId, seq, firstMs, chars, sentMs, receivedMs })
    .from(recordingBatchTable)
    .where(eq(recordingBatchTable.recordingId, recordingId as Id<'recording'>))
    .orderBy(asc(writerId), asc(seq));

  const writers = new Map<string, BatchInfo[]>();
  for (const row of rows) {
    const own = writers.get(row.writerId);
    if (own) own.push(row);
    else writers.set(row.writerId, [row]);
  }

  const missing: MissingBatches[] = [];
  const batches: PlannedBatch[] = [];
  for (const [writer, own] of writers) {
    own.forEach((batch, i) => {
      const expected = i === 0 ? 0 : own[i - 1].seq + 1;
      if (batch.seq > expected) {
        missing.push({
          type: 'missing_batches',
          writerId: writer,
          from: expected,
          to: batch.seq - 1,
        });
      }
    });
    batches.push(...planWriter(own, startedAt));
  }
  // Stable, and a writer's own batches never start before the previous one, so
  // they stay in order.
  return { batches: batches.sort((a, b) => a.startMs - b.startMs), missing };
}

/** Every record of the attempt in the order it happened, reading a page of batches at a time. */
export async function* readBatches(
  db: PostgresJsDatabase,
  batches: PlannedBatch[]
): AsyncGenerator<AttemptEntry> {
  const lastTime = new Map<string, number>();
  let waiting: AttemptEntry[] = [];

  for (let from = 0; from < batches.length; ) {
    let to = from;
    for (let chars = 0; to < batches.length && to - from < PAGE_ROWS && chars < PAGE_CHARS; to++) {
      chars += batches[to].chars;
    }
    const rows = await db
      .select({ id: recordingBatchTable.id, records: recordingBatchTable.records })
      .from(recordingBatchTable)
      .where(
        inArray(
          recordingBatchTable.id,
          batches.slice(from, to).map((batch) => batch.id)
        )
      );
    const records = new Map(rows.map((row) => [row.id, row.records]));

    for (const { id, writerId, skew, startMs, receivedMs } of batches.slice(from, to)) {
      // Nothing still to come happened before this batch started.
      yield* waiting.filter((entry) => entry.t < startMs);
      waiting = waiting.filter((entry) => entry.t >= startMs);
      for (const record of records.get(id) ?? []) {
        const t = Math.max(
          startMs,
          lastTime.get(writerId) ?? 0,
          Math.min(receivedMs, Math.round(record.t + skew))
        );
        lastTime.set(writerId, t);
        waiting.push({ ...record, t, writerId });
      }
      waiting.sort((a, b) => a.t - b.t);
    }
    from = to;
  }
  yield* waiting;
}

/**
 * Every tab has its own copy of the code, and its edits only make sense
 * against that copy. When two tabs take turns on the same question, start each
 * turn from the full text that tab was showing.
 */
export function untangleTabs() {
  const tabs = new Map<string, Map<string, string>>();
  const lastWriter = new Map<string, string>();
  return ({ writerId, data }: AttemptEntry): EditorTextRecord => {
    const record = data as EditorTextRecord;
    const texts = tabs.get(writerId) ?? new Map<string, string>();
    tabs.set(writerId, texts);
    editorTextsKind.apply(texts, record, { id: writerId, kind: 'human' });
    const switched = (lastWriter.get(record.key) ?? writerId) !== writerId;
    lastWriter.set(record.key, writerId);
    if (!switched || record.op === 'set') return record;
    return { op: 'set', key: record.key, text: texts.get(record.key) ?? '' };
  };
}
