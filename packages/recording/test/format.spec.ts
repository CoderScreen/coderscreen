import * as encoding from 'lib0/encoding';
import { describe, expect, it } from 'vitest';
import {
  type Analyzer,
  analyzeRecording,
  buildSegments,
  computeSessions,
  decodeRecords,
  decodeSegment,
  encodeRecords,
  encodeSegment,
  eventsKind,
  gzip,
  type RecordEntry,
  segmentKey,
  UnsupportedFormatError,
} from '../src';
import { alice, bob, memorySource, metaFor } from './helpers';

const T0 = 1_765_000_000_000;

describe('record blocks', () => {
  it('round-trip records, actors and times', () => {
    const records: RecordEntry[] = [
      { t: T0, type: 0, actor: alice, payload: new Uint8Array([1, 2]) },
      { t: T0 + 5, type: 1, actor: bob, payload: new Uint8Array([]) },
      { t: T0 + 70_000, type: 0, actor: alice, payload: new Uint8Array([9]) },
    ];
    expect(decodeRecords(encodeRecords(records))).toEqual(records);
  });

  it('never lets time go backwards, keeping the original order', () => {
    const records: RecordEntry[] = [
      { t: T0 + 10, type: 0, actor: alice, payload: new Uint8Array([1]) },
      { t: T0, type: 0, actor: alice, payload: new Uint8Array([2]) },
    ];
    const decoded = decodeRecords(encodeRecords(records));
    expect(decoded.map((r) => r.t)).toEqual([T0 + 10, T0 + 10]);
    expect(decoded.map((r) => r.payload[0])).toEqual([1, 2]);
  });
});

describe('segments', () => {
  it('round-trip through gzip', async () => {
    const segment = {
      kindId: 'events@1',
      stream: 'events',
      seq: 3,
      startMs: T0,
      endMs: T0 + 1000,
      trust: 'client' as const,
      snapshot: new Uint8Array([7, 7]),
      records: [{ t: T0, type: 0, actor: alice, payload: new Uint8Array([1]) }],
    };
    const decoded = await decodeSegment(await encodeSegment(segment));
    expect(decoded).toEqual({ formatVersion: 1, ...segment });
  });

  it('rejects a segment from a newer format with a typed error', async () => {
    const encoder = encoding.createEncoder();
    for (const b of [0x43, 0x53, 0x52, 0x53]) encoding.writeUint8(encoder, b);
    encoding.writeVarUint(encoder, 99);
    const bytes = await gzip(encoding.toUint8Array(encoder));
    await expect(decodeSegment(bytes)).rejects.toBeInstanceOf(UnsupportedFormatError);
  });

  it('pads sequence numbers in keys so they sort', () => {
    expect(segmentKey('org_1', 'rec_1', 'doc', 12)).toBe(
      'recordings/v1/org_1/rec_1/doc/000012.seg'
    );
  });
});

describe('computeSessions', () => {
  it('counts short gaps as active time and splits sessions at long ones', () => {
    const minute = 60_000;
    const { sessions, activeMs } = computeSessions([
      T0,
      T0 + 30_000,
      T0 + 30_000 + 5 * minute, // idle gap: not active, same session
      T0 + 30_000 + 5 * minute + 10_000,
      T0 + 3 * 60 * minute, // new session
    ]);
    expect(sessions).toHaveLength(2);
    expect(activeMs).toBe(40_000);
    expect(sessions[0].activeMs).toBe(40_000);
  });
});

describe('analyzeRecording', () => {
  it('feeds every record to analyzers and builds the index', async () => {
    const entries: RecordEntry[] = Array.from({ length: 50 }, (_, i) => ({
      t: T0 + i * 10_000,
      actor: i % 2 ? alice : bob,
      ...eventsKind.encodeRecord({ type: i % 5 === 0 ? 'run' : 'blur' }),
    }));
    const segments = await buildSegments({
      kind: eventsKind,
      stream: 'events',
      trust: 'server',
      snapshot: new Uint8Array(),
      records: entries,
      maxMs: 120_000,
    });

    let runs = 0;
    const counter: Analyzer = {
      id: 'runs',
      version: 1,
      record: (_stream, _entry, decoded) => {
        if ((decoded as { type: string }).type === 'run') {
          runs++;
        }
      },
      finish: () => ({ data: { runs }, markers: [{ t: T0, type: 'run' }] }),
    };

    const result = await analyzeRecording({
      streams: [metaFor('events', eventsKind, segments)],
      source: memorySource('events', segments),
      analyzers: [counter],
    });
    expect(result.issues).toEqual([]);
    expect(result.summary.runs).toEqual({ version: 1, data: { runs: 10 } });
    expect(result.index.markers).toHaveLength(1);
    expect(result.index.actors.map((a) => a.id).sort()).toEqual(['u_alice', 'u_bob']);
    expect(result.index.startedAt).toBe(T0);
    expect(result.index.endedAt).toBe(T0 + 49 * 10_000);
  });

  it('reports a stream of a kind this build does not know', async () => {
    const result = await analyzeRecording({
      streams: [{ name: 'x', kind: 'future@9', trust: 'server', segments: [] }],
      source: { get: async () => null },
      analyzers: [],
    });
    expect(result.issues).toEqual([{ type: 'unknown_kind', stream: 'x', kind: 'future@9' }]);
  });
});
