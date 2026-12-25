import { decodeSegment, UnsupportedFormatError } from './format';
import type { StreamKind } from './kinds';
import type { RecordEntry, SegmentData, SegmentInfo, StreamMeta } from './model';

/**
 * Where segments come from: R2 in the Worker, an authenticated route in the
 * browser. Null means the segment doesn't exist; throw for a failure worth
 * retrying, so it isn't mistaken for lost data.
 */
export interface SegmentSource {
  get(stream: string, seq: number): Promise<Uint8Array | null>;
}

export type ReplayIssue =
  | { type: 'missing_segment'; stream: string; seq: number }
  | { type: 'corrupt_segment'; stream: string; seq: number; message: string }
  | { type: 'unsupported_format'; stream: string; seq: number; version: number }
  | { type: 'snapshot_mismatch'; stream: string; seq: number }
  | { type: 'missing_updates'; stream: string; seq: number }
  | { type: 'bad_record'; stream: string; seq: number; index: number; message: string };

const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Decode a record and apply it. A record that can't be used is skipped, never fatal. */
function applyEntry<State>(
  kind: StreamKind<State>,
  state: State,
  entry: RecordEntry
): { ok: true; state: State; decoded: unknown } | { ok: false; message: string } {
  try {
    const decoded = kind.decodeRecord(entry.type, entry.payload);
    return { ok: true, state: kind.apply(state, decoded, entry.actor), decoded };
  } catch (err) {
    return { ok: false, message: messageOf(err) };
  }
}

/** Apply one segment's records in order, collecting the ones that had to be skipped. */
export function applyEntries<State>(params: {
  kind: StreamKind<State>;
  state: State;
  stream: string;
  seq: number;
  records: RecordEntry[];
  onRecord?: (entry: RecordEntry, decoded: unknown, state: State) => void;
}): { state: State; issues: ReplayIssue[] } {
  const { kind, stream, seq } = params;
  const issues: ReplayIssue[] = [];
  let { state } = params;
  params.records.forEach((entry, index) => {
    const result = applyEntry(kind, state, entry);
    if (!result.ok) {
      issues.push({ type: 'bad_record', stream, seq, index, message: result.message });
      return;
    }
    state = result.state;
    params.onRecord?.(entry, result.decoded, state);
  });
  return { state, issues };
}

async function openSegment<State>(
  kind: StreamKind<State>,
  source: SegmentSource,
  stream: string,
  seq: number
): Promise<{ segment: SegmentData; snapshot: State } | { issue: ReplayIssue }> {
  const bytes = await source.get(stream, seq);
  if (!bytes) return { issue: { type: 'missing_segment', stream, seq } };
  try {
    const segment = await decodeSegment(bytes);
    return { segment, snapshot: kind.loadSnapshot(segment.snapshot) };
  } catch (err) {
    if (err instanceof UnsupportedFormatError) {
      return { issue: { type: 'unsupported_format', stream, seq, version: err.version } };
    }
    return { issue: { type: 'corrupt_segment', stream, seq, message: messageOf(err) } };
  }
}

/**
 * Replay a whole stream in order, calling `onRecord` after each record is
 * applied. Damage is reported, not thrown: after a segment that's missing or
 * unreadable, replay carries on from the next segment's snapshot.
 */
export async function replayStream<State>(params: {
  kind: StreamKind<State>;
  meta: StreamMeta;
  source: SegmentSource;
  /** Replay is starting, or starting again after a gap, from `state`. */
  onStart?: (state: State, startMs: number) => void;
  onRecord?: (entry: RecordEntry, decoded: unknown, state: State) => void;
}): Promise<{ state: State; issues: ReplayIssue[] }> {
  const { kind, meta, source } = params;
  const stream = meta.name;
  const issues: ReplayIssue[] = [];
  let state = kind.create();
  // Nothing to carry over: the next segment starts from its own snapshot.
  let fresh = true;
  let nextSeq = 0;
  // The first segment after which updates were still missing. An update that
  // turns up later clears it.
  let incompleteSeq: number | null = null;

  const reportIncomplete = () => {
    if (incompleteSeq !== null) {
      issues.push({ type: 'missing_updates', stream, seq: incompleteSeq });
      incompleteSeq = null;
    }
  };

  const segments = [...meta.segments].sort((a, b) => a.seq - b.seq);
  for (const { seq } of segments) {
    for (; nextSeq < seq; nextSeq++) {
      issues.push({ type: 'missing_segment', stream, seq: nextSeq });
      fresh = true;
    }
    nextSeq = seq + 1;

    const opened = await openSegment(kind, source, stream, seq);
    if ('issue' in opened) {
      issues.push(opened.issue);
      fresh = true;
      continue;
    }
    const { segment, snapshot } = opened;

    // The replayed state must match what the next segment says it starts from.
    if (!fresh && (await kind.fingerprint(state)) !== (await kind.fingerprint(snapshot))) {
      issues.push({ type: 'snapshot_mismatch', stream, seq });
      fresh = true;
    }
    if (fresh) {
      reportIncomplete();
      state = snapshot;
      fresh = false;
      params.onStart?.(state, segment.startMs);
    }

    const applied = applyEntries({
      kind,
      state,
      stream,
      seq,
      records: segment.records,
      onRecord: params.onRecord,
    });
    state = applied.state;
    issues.push(...applied.issues);

    if (!kind.isIncomplete?.(state)) incompleteSeq = null;
    else incompleteSeq ??= seq;
  }
  reportIncomplete();

  return { state, issues };
}

export type SeekResult<State> =
  | { status: 'ok'; state: State }
  /** Nothing was recorded, or it can't be read, between these times. */
  | { status: 'gap'; fromMs: number; toMs: number }
  /** A newer seek started before this one finished. Ignore it. */
  | { status: 'superseded' };

/**
 * Moves through one stream for the player. Going forward applies records to
 * the current state; going back, or jumping to another segment, starts again
 * from that segment's snapshot, so a seek costs at most one segment of replay.
 */
export class StreamCursor<State> {
  private readonly segments: SegmentInfo[];
  private position: { seq: number; record: number; time: number; state: State } | null = null;
  private latestSeek = 0;

  constructor(
    private readonly kind: StreamKind<State>,
    meta: StreamMeta,
    private readonly load: (seq: number) => Promise<SegmentData | null>,
    private readonly on: {
      /** Replay is starting again from `state`. */
      start?: (state: State) => void;
      apply?: (entry: RecordEntry, decoded: unknown, state: State) => void;
    } = {}
  ) {
    this.segments = [...meta.segments].sort((a, b) => a.seq - b.seq);
  }

  async seek(t: number): Promise<SeekResult<State>> {
    const id = ++this.latestSeek;
    if (this.segments.length === 0) return { status: 'ok', state: this.kind.create() };

    // The segment holding `t`: the last one starting at or before it.
    let index = 0;
    this.segments.forEach((segment, i) => {
      if (segment.startMs <= t) index = i;
    });
    const info = this.segments[index];
    const next = this.segments[index + 1];
    if (next && next.seq !== info.seq + 1 && t > info.endMs) {
      return { status: 'gap', fromMs: info.endMs, toMs: next.startMs };
    }

    const segment = await this.load(info.seq);
    // Everything below is synchronous, so two seeks can't mix their states.
    if (id !== this.latestSeek) return { status: 'superseded' };
    const gap = { status: 'gap', fromMs: info.startMs, toMs: next?.startMs ?? info.endMs } as const;
    if (!segment) return gap;

    let position = this.position;
    if (!position || position.seq !== info.seq || t < position.time) {
      try {
        const state = this.kind.loadSnapshot(segment.snapshot);
        position = { seq: info.seq, record: 0, time: segment.startMs, state };
      } catch {
        return gap;
      }
      this.position = position;
      this.on.start?.(position.state);
    }

    while (position.record < segment.records.length && segment.records[position.record].t <= t) {
      const entry = segment.records[position.record];
      position.record++;
      // Finalizing already reported records that can't be used; show the rest.
      const result = applyEntry(this.kind, position.state, entry);
      if (!result.ok) continue;
      position.state = result.state;
      this.on.apply?.(entry, result.decoded, position.state);
    }
    position.time = t;
    return { status: 'ok', state: position.state };
  }
}
