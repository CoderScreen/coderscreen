import { describe, expect, it } from 'vitest';
import {
  type Actor,
  buildSegments,
  type RecordEntry,
  replayStream,
  StreamCursor,
  type StreamKind,
} from '../src';
import { decodeSegment } from '../src/format';
import { memorySource, metaFor } from './helpers';

/**
 * The checks every stream kind must pass. A new kind is done when it passes
 * this suite with a generator of realistic records.
 */
export function streamKindContract<State, Rec>(
  kind: StreamKind<State, Rec>,
  generate: (seed: number) => {
    initial: State;
    steps: Array<{ t: number; actor: Actor; record: Rec }>;
  }
) {
  describe(`${kind.id} contract`, () => {
    const build = (seed: number) => {
      const { initial, steps } = generate(seed);
      const entries: RecordEntry[] = steps.map(({ t, actor, record }) => ({
        t,
        actor,
        ...kind.encodeRecord(record),
      }));
      return { initial, steps, entries };
    };

    it('round-trips snapshots and records', async () => {
      const { initial, steps } = generate(1);
      const snapshot = kind.encodeSnapshot(initial);
      expect(await kind.fingerprint(kind.loadSnapshot(snapshot))).toBe(
        await kind.fingerprint(initial)
      );
      for (const { record } of steps.slice(0, 20)) {
        const { type, payload } = kind.encodeRecord(record);
        const again = kind.encodeRecord(kind.decodeRecord(type, payload));
        expect(again.type).toBe(type);
        expect(Array.from(again.payload)).toEqual(Array.from(payload));
      }
    });

    it('replays segments to the same state as applying records directly', async () => {
      for (const seed of [2, 3, 4]) {
        const { initial, steps, entries } = build(seed);
        let direct = kind.loadSnapshot(kind.encodeSnapshot(initial));
        for (const { record, actor } of steps) direct = kind.apply(direct, record, actor);

        const segments = await buildSegments({
          kind,
          stream: 's',
          trust: 'server',
          snapshot: kind.encodeSnapshot(initial),
          records: entries,
          maxMs: 60_000,
          maxBytes: 2_000,
        });
        expect(segments.length).toBeGreaterThan(1);

        const { state, issues } = await replayStream({
          kind,
          meta: metaFor('s', kind, segments),
          source: memorySource('s', segments),
        });
        expect(issues).toEqual([]);
        expect(await kind.fingerprint(state)).toBe(await kind.fingerprint(direct));
      }
    });

    it('seeks forwards and backwards to the state at any time', async () => {
      const { initial, steps, entries } = build(5);
      const segments = await buildSegments({
        kind,
        stream: 's',
        trust: 'server',
        snapshot: kind.encodeSnapshot(initial),
        records: entries,
        maxMs: 60_000,
        maxBytes: 2_000,
      });
      const decoded = new Map(
        await Promise.all(
          segments.map(async (s) => [s.data.seq, await decodeSegment(s.bytes)] as const)
        )
      );
      const cursor = new StreamCursor(
        kind,
        metaFor('s', kind, segments),
        async (seq) => decoded.get(seq) ?? null
      );

      const expectedAt = async (t: number) => {
        let state = kind.loadSnapshot(kind.encodeSnapshot(initial));
        for (const step of steps) {
          if (step.t > t) break;
          state = kind.apply(state, step.record, step.actor);
        }
        return kind.fingerprint(state);
      };

      const first = steps[0].t;
      const last = steps[steps.length - 1].t;
      const times = [last, first + (last - first) / 2, first, last, first + (last - first) / 3];
      // Every segment boundary, and just before and after it.
      for (const s of segments) times.push(s.data.startMs - 1, s.data.startMs, s.data.startMs + 1);
      for (const t of times) {
        const result = await cursor.seek(t);
        if (result.status !== 'ok') throw new Error(`seek returned ${result.status}`);
        expect(await kind.fingerprint(result.state)).toBe(await expectedAt(t));
      }
    });

    it('reports a missing segment instead of failing', async () => {
      const { initial, entries } = build(6);
      const segments = await buildSegments({
        kind,
        stream: 's',
        trust: 'server',
        snapshot: kind.encodeSnapshot(initial),
        records: entries,
        maxMs: 60_000,
        maxBytes: 2_000,
      });
      expect(segments.length).toBeGreaterThan(2);
      const withoutOne = segments.filter((s) => s.data.seq !== 1);
      const { issues } = await replayStream({
        kind,
        meta: metaFor('s', kind, segments),
        source: memorySource('s', withoutOne),
      });
      // Nothing else to report: replay picks up again from segment 2's snapshot.
      expect(issues).toEqual([{ type: 'missing_segment', stream: 's', seq: 1 }]);
    });
  });
}
