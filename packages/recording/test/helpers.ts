import type { Actor, RecordEntry, StreamKind, StreamMeta } from '../src';
import type { SegmentSource } from '../src/replay';
import type { BuiltSegment } from '../src/segments';

export const alice: Actor = { id: 'u_alice', kind: 'human', name: 'Alice', role: 'candidate' };
export const bob: Actor = { id: 'u_bob', kind: 'human', name: 'Bob', role: 'interviewer' };

/** Deterministic random numbers so failures reproduce. */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

export function toEntries<Rec>(
  kind: StreamKind<unknown, Rec>,
  records: Array<{ t: number; actor: Actor; record: Rec }>
): RecordEntry[] {
  return records.map(({ t, actor, record }) => ({ t, actor, ...kind.encodeRecord(record) }));
}

export function memorySource(stream: string, segments: BuiltSegment[]): SegmentSource {
  const bySeq = new Map(segments.map((s) => [s.data.seq, s.bytes]));
  return {
    get: async (name, seq) => (name === stream ? (bySeq.get(seq) ?? null) : null),
  };
}

export function metaFor(
  stream: string,
  kind: StreamKind,
  segments: BuiltSegment[],
  trust: StreamMeta['trust'] = 'server'
): StreamMeta {
  return {
    name: stream,
    kind: kind.id,
    trust,
    segments: segments.map((s) => ({
      seq: s.data.seq,
      startMs: s.data.startMs,
      endMs: s.data.endMs,
      bytes: s.bytes.byteLength,
      records: s.data.records.length,
    })),
  };
}
