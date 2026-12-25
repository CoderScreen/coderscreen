import { clampTimes, encodeSegment, FORMAT_VERSION } from './format';
import type { StreamKind } from './kinds';
import type { RecordEntry, SegmentData, Trust } from './model';
import { applyEntries, type ReplayIssue } from './replay';

export const SEGMENT_MAX_MS = 5 * 60 * 1000;
export const SEGMENT_MAX_BYTES = 256 * 1024;

export interface BuiltSegment {
  data: SegmentData;
  bytes: Uint8Array;
  /** State after the segment's last record, encoded: the next segment's snapshot. */
  nextSnapshot: Uint8Array;
  /** Records that couldn't be applied. They're still in the segment, as they arrived. */
  issues: ReplayIssue[];
}

/**
 * Turn an ordered run of records into one segment. The snapshot is the state
 * before the first record; the state after the last one is rebuilt by replay
 * (not read from any live object), so a crashed rollover can always be redone
 * from what's stored.
 */
export async function buildSegment(params: {
  kind: StreamKind;
  stream: string;
  seq: number;
  trust: Trust;
  snapshot: Uint8Array;
  records: RecordEntry[];
  /** The previous segment's `endMs`: this one never starts before it. */
  notBeforeMs?: number;
}): Promise<BuiltSegment> {
  const { kind, stream, seq } = params;
  const records = clampTimes(params.records, params.notBeforeMs);
  const { state, issues } = applyEntries({
    kind,
    state: kind.loadSnapshot(params.snapshot),
    stream,
    seq,
    records,
  });
  if (kind.isIncomplete?.(state)) issues.push({ type: 'missing_updates', stream, seq });

  const startMs = records[0]?.t ?? params.notBeforeMs ?? Date.now();
  const endMs = records[records.length - 1]?.t ?? startMs;
  const data: SegmentData = {
    formatVersion: FORMAT_VERSION,
    kindId: kind.id,
    stream,
    seq,
    startMs,
    endMs,
    trust: params.trust,
    snapshot: params.snapshot,
    records,
  };
  return {
    data,
    bytes: await encodeSegment(data),
    nextSnapshot: kind.encodeSnapshot(state),
    issues,
  };
}

/**
 * Split a whole stream into segments at most `maxMs` long and roughly
 * `maxBytes` of payload each. Used when all records are known up front (for
 * example a finished assessment's batches).
 */
export async function buildSegments(params: {
  kind: StreamKind;
  stream: string;
  trust: Trust;
  snapshot: Uint8Array;
  records: RecordEntry[];
  firstSeq?: number;
  /** When adding to a stream that already has segments, the last one's `endMs`. */
  notBeforeMs?: number;
  maxMs?: number;
  maxBytes?: number;
}): Promise<BuiltSegment[]> {
  const maxMs = params.maxMs ?? SEGMENT_MAX_MS;
  const maxBytes = params.maxBytes ?? SEGMENT_MAX_BYTES;
  const segments: BuiltSegment[] = [];
  let snapshot = params.snapshot;
  let seq = params.firstSeq ?? 0;
  let chunk: RecordEntry[] = [];
  let chunkBytes = 0;

  const flush = async () => {
    if (chunk.length === 0) return;
    const built = await buildSegment({
      kind: params.kind,
      stream: params.stream,
      seq,
      trust: params.trust,
      snapshot,
      records: chunk,
    });
    segments.push(built);
    snapshot = built.nextSnapshot;
    seq++;
    chunk = [];
    chunkBytes = 0;
  };

  // Clamped before splitting, so segment boundaries follow the times that get stored.
  for (const record of clampTimes(params.records, params.notBeforeMs)) {
    if (chunk.length > 0 && (record.t - chunk[0].t >= maxMs || chunkBytes >= maxBytes)) {
      await flush();
    }
    chunk.push(record);
    chunkBytes += record.payload.byteLength;
  }
  await flush();
  return segments;
}
