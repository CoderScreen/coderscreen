import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  analyzeRecording,
  buildSegment,
  buildSegments,
  decodeRecords,
  encodeJson,
  encodeRecords,
  eventsKind,
  type RecordEntry,
  replayStream,
  StreamCursor,
  type StreamKind,
} from '../src';
import { type EditorTextRecord, editorTextsKind } from '../src/kinds/editorTexts';
import { yjsDocKind } from '../src/kinds/yjsDoc';
import { alice, memorySource, metaFor, toEntries } from './helpers';

const T0 = 1_765_000_000_000;
const LETTERS = 'abcdefghijklmnopqrst';

const build = (kind: StreamKind, records: RecordEntry[], maxMs = 5_000) =>
  buildSegments({
    kind,
    stream: 's',
    trust: 'client',
    snapshot: kind.encodeSnapshot(kind.create()),
    records,
    maxMs,
  });

/** One letter a second. */
const typing = () =>
  toEntries(
    editorTextsKind as StreamKind<unknown, EditorTextRecord>,
    [...LETTERS].map((insert, i) => ({
      t: T0 + i * 1000,
      actor: alice,
      record: { op: 'edit' as const, key: 'q', from: i, to: i, insert },
    }))
  );

/** The same letters, as the Yjs updates a room would receive. */
function typingYjs(): RecordEntry[] {
  const doc = new Y.Doc();
  const records: RecordEntry[] = [];
  doc.on('updateV2', (update: Uint8Array) => {
    records.push({ t: T0 + records.length * 1000, type: 0, actor: alice, payload: update });
  });
  for (const letter of LETTERS) doc.getText('t').insert(doc.getText('t').length, letter);
  return records;
}

async function cursorOver(options: { missing?: number; delayMs?: (seq: number) => number } = {}) {
  const segments = await build(editorTextsKind, typing());
  return new StreamCursor(editorTextsKind, metaFor('s', editorTextsKind, segments), async (seq) => {
    await new Promise((resolve) => setTimeout(resolve, options.delayMs?.(seq) ?? 0));
    return seq === options.missing
      ? null
      : (segments.find((s) => s.data.seq === seq)?.data ?? null);
  });
}

describe('seeking', () => {
  it('keeps only the latest of overlapping seeks, whichever loads first', async () => {
    for (const delayMs of [(seq: number) => 10 - seq, (seq: number) => seq * 5]) {
      const cursor = await cursorOver({ delayMs });
      const [first, second] = await Promise.all([
        cursor.seek(T0 + 3_000),
        cursor.seek(T0 + 12_000),
      ]);
      expect(first).toEqual({ status: 'superseded' });
      expect(second).toEqual({ status: 'ok', state: new Map([['q', 'abcdefghijklm']]) });
      expect(await cursor.seek(T0 + 13_000)).toEqual({
        status: 'ok',
        state: new Map([['q', 'abcdefghijklmn']]),
      });
    }
  });

  it('says there is a gap instead of showing another moment', async () => {
    const cursor = await cursorOver({ missing: 2 });
    await cursor.seek(T0 + 2_000);
    expect(await cursor.seek(T0 + 12_000)).toEqual({
      status: 'gap',
      fromMs: T0 + 10_000,
      toMs: T0 + 15_000,
    });
    expect(await cursor.seek(T0 + 3_000)).toEqual({
      status: 'ok',
      state: new Map([['q', 'abcd']]),
    });
  });

  it('finds the gap when the segment is not even listed', async () => {
    const segments = (await build(editorTextsKind, typing())).filter((s) => s.data.seq !== 2);
    const cursor = new StreamCursor(
      editorTextsKind,
      metaFor('s', editorTextsKind, segments),
      async (seq) => segments.find((s) => s.data.seq === seq)?.data ?? null
    );
    expect(await cursor.seek(T0 + 12_000)).toMatchObject({ status: 'gap' });
  });
});

describe('damaged recordings', () => {
  it('reports an unreadable segment and replays the rest', async () => {
    const segments = await build(editorTextsKind, typing());
    const whole = segments[1].bytes;
    for (const bytes of [new Uint8Array([1, 2, 3]), whole.slice(0, whole.length - 12)]) {
      const damaged = segments.map((s) => (s.data.seq === 1 ? { ...s, bytes } : s));
      const { state, issues } = await replayStream({
        kind: editorTextsKind,
        meta: metaFor('s', editorTextsKind, segments),
        source: memorySource('s', damaged),
      });
      expect(issues).toEqual([
        { type: 'corrupt_segment', stream: 's', seq: 1, message: expect.any(String) },
      ]);
      expect(state.get('q')).toBe(LETTERS);
    }
  });

  it("doesn't hide a failed read as lost data", async () => {
    const segments = await build(editorTextsKind, typing());
    const replay = replayStream({
      kind: editorTextsKind,
      meta: metaFor('s', editorTextsKind, segments),
      source: { get: () => Promise.reject(new Error('R2 unavailable')) },
    });
    await expect(replay).rejects.toThrow('R2 unavailable');
  });

  it('skips a record that cannot be applied, and says so', async () => {
    const records = typingYjs();
    records.splice(3, 0, { ...records[3], payload: new Uint8Array([1, 2, 3]) });
    const segments = await build(yjsDocKind, records);
    expect(segments.flatMap((s) => s.issues)).toMatchObject([{ type: 'bad_record', index: 3 }]);

    const { state, issues } = await replayStream({
      kind: yjsDocKind,
      meta: metaFor('s', yjsDocKind, segments),
      source: memorySource('s', segments),
    });
    expect(issues).toMatchObject([{ type: 'bad_record', seq: 0, index: 3 }]);
    expect(state.getText('t').toString()).toBe(LETTERS);
  });

  it('reports a lost Yjs update', async () => {
    const segments = await build(
      yjsDocKind,
      typingYjs().filter((_, i) => i !== 5)
    );
    const { issues } = await analyzeRecording({
      streams: [metaFor('s', yjsDocKind, segments)],
      source: memorySource('s', segments),
      analyzers: [],
    });
    expect(issues).toEqual([{ type: 'missing_updates', stream: 's', seq: 1 }]);
    expect(segments[1].issues).toEqual([{ type: 'missing_updates', stream: 's', seq: 1 }]);
  });

  it('notices segments missing from the metadata', async () => {
    const records: RecordEntry[] = [...LETTERS].map((_, i) => ({
      t: T0 + i * 1000,
      actor: alice,
      ...eventsKind.encodeRecord({ type: 'run' }),
    }));
    const segments = (await build(eventsKind, records)).filter((s) => ![0, 2].includes(s.data.seq));
    const { issues } = await replayStream({
      kind: eventsKind,
      meta: metaFor('s', eventsKind, segments),
      source: memorySource('s', segments),
    });
    expect(issues).toEqual([
      { type: 'missing_segment', stream: 's', seq: 0 },
      { type: 'missing_segment', stream: 's', seq: 2 },
    ]);
  });
});

describe('times and actors', () => {
  it('stores segment times that match their records when the clock steps back', async () => {
    const at = [0, 250_000, 100_000, 260_000, 120_000, 600_000].map((ms) => T0 + ms);
    const records = typing()
      .slice(0, at.length)
      .map((record, i) => ({ ...record, t: at[i] }));
    const segments = await build(editorTextsKind, records, 255_000);
    let previousEnd = 0;
    for (const { data, bytes } of segments) {
      expect(data.startMs).toBe(data.records[0].t);
      expect(data.endMs).toBe(data.records[data.records.length - 1].t);
      expect(data.startMs).toBeGreaterThanOrEqual(previousEnd);
      expect(bytes.byteLength).toBeGreaterThan(0);
      previousEnd = data.endMs;
    }
    expect(previousEnd).toBe(T0 + 600_000);

    const next = await buildSegment({
      kind: editorTextsKind,
      stream: 's',
      seq: segments.length,
      trust: 'client',
      snapshot: segments[segments.length - 1].nextSnapshot,
      records: typing().slice(0, 1),
      notBeforeMs: previousEnd,
    });
    expect(next.data.startMs).toBe(previousEnd);
  });

  it("keeps a change to an actor's details", async () => {
    const agent = { id: 'a', kind: 'agent' as const, model: 'm1' };
    const record = (model: string, t: number): RecordEntry => ({
      t,
      actor: { ...agent, model },
      ...eventsKind.encodeRecord({ type: 'run' }),
    });
    const records = [record('m1', T0), record('m2', T0 + 1), record('m1', T0 + 2)];
    expect(decodeRecords(encodeRecords(records))).toEqual(records);

    const segments = await build(eventsKind, records);
    const { index } = await analyzeRecording({
      streams: [metaFor('s', eventsKind, segments)],
      source: memorySource('s', segments),
      analyzers: [],
    });
    expect(index.actors.map((a) => a.model)).toEqual(['m2', 'm1']);
  });
});

describe('records from a browser we cannot trust', () => {
  it.each([
    [0, ['q', 5]],
    [0, null],
    [0, { key: 'q' }],
    [1, ['q', 0, 0]],
    [1, ['q', '0', 1, 'x']],
    [1, ['q', -1, 0, 'x']],
    [1, ['q', 0.5, 1, 'x']],
    [1, ['q', 3, 1, 'x']],
    [1, [5, 0, 0, 'x']],
  ])('rejects editor record %i %j', (type, value) => {
    expect(() => editorTextsKind.decodeRecord(type, encodeJson(value))).toThrow();
  });

  it.each([
    [null],
    ['paste'],
    [[]],
    [{}],
    [{ type: 5 }],
    [{ type: 'paste' }],
    [{ type: 'paste', chars: 'many' }],
    [{ type: 'paste', chars: -1 }],
    [{ type: 'question', questionId: {} }],
  ])('rejects event %j', (value) => {
    expect(() => eventsKind.decodeRecord(0, encodeJson(value))).toThrow();
  });

  it.each([{ type: 'run' }, { type: 'from_the_future', x: 1 }, { type: 'constructor' }])(
    'accepts event %j',
    (event) => {
      expect(eventsKind.decodeRecord(0, encodeJson(event))).toEqual(event);
    }
  );

  it.each(['constructor', '__proto__', 'toString'])('treats %s as an ordinary key', async (key) => {
    const records = [0, 1, 2].map((i) => ({
      ...typing()[i],
      ...editorTextsKind.encodeRecord({ op: 'edit', key, from: i, to: i, insert: 'x' }),
    }));
    const segments = await build(editorTextsKind, records, 1_000);
    const { state, issues } = await replayStream({
      kind: editorTextsKind,
      meta: metaFor('s', editorTextsKind, segments),
      source: memorySource('s', segments),
    });
    expect(issues).toEqual([]);
    expect(state.get(key)).toBe('xxx');
  });
});
