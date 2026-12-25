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

interface StreamParams {
  kind: StreamKind;
  stream: string;
  trust: Trust;
  snapshot: Uint8Array;
  firstSeq?: number;
  /** When adding to a stream that already has segments, the last one's `endMs`. */
  notBeforeMs?: number;
  maxMs?: number;
  maxBytes?: number;
}

/**
 * Splits a stream into segments at most `maxMs` long and roughly `maxBytes` of
 * payload each, holding only the current one in memory.
 */
export class SegmentBuilder {
  private snapshot: Uint8Array;
  private seq: number;
  private endMs: number;
  private chunk: RecordEntry[] = [];
  private chunkBytes = 0;

  constructor(private readonly params: StreamParams) {
    this.snapshot = params.snapshot;
    this.seq = params.firstSeq ?? 0;
    this.endMs = params.notBeforeMs ?? 0;
  }

  /** Add the next record. Returns the previous segment if this record starts a new one. */
  async add(entry: RecordEntry): Promise<BuiltSegment | null> {
    const { maxMs = SEGMENT_MAX_MS, maxBytes = SEGMENT_MAX_BYTES } = this.params;
    // Clamped before splitting, so boundaries follow the times that get stored.
    const [record] = clampTimes([entry], this.endMs);
    const isFull =
      this.chunk.length > 0 && (record.t - this.chunk[0].t >= maxMs || this.chunkBytes >= maxBytes);
    const segment = isFull ? await this.end() : null;
    this.chunk.push(record);
    this.chunkBytes += record.payload.byteLength;
    this.endMs = record.t;
    return segment;
  }

  /** The last segment, if there's anything left to put in it. */
  async end(): Promise<BuiltSegment | null> {
    if (this.chunk.length === 0) return null;
    const { kind, stream, trust } = this.params;
    const segment = await buildSegment({
      kind,
      stream,
      trust,
      seq: this.seq++,
      snapshot: this.snapshot,
      records: this.chunk,
    });
    this.snapshot = segment.nextSnapshot;
    this.chunk = [];
    this.chunkBytes = 0;
    return segment;
  }
}

/** All of a stream's segments at once, when its records are already in memory. */
export async function buildSegments(
  params: StreamParams & { records: RecordEntry[] }
): Promise<BuiltSegment[]> {
  const builder = new SegmentBuilder(params);
  const segments: BuiltSegment[] = [];
  for (const record of params.records) {
    const segment = await builder.add(record);
    if (segment) segments.push(segment);
  }
  const last = await builder.end();
  return last ? [...segments, last] : segments;
}
