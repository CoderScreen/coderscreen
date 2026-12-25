import {
  type Actor,
  buildSegment,
  type RecordEntry,
  type StreamMeta,
} from '@coderscreen/recording';
import { yjsDocKind } from '@coderscreen/recording/yjs-doc';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  colorOf,
  RoomReplay,
  readChat,
  readCode,
  readColors,
  readFiles,
  readOutput,
} from './roomReplay';
import { loadRecording } from './segments';

const host: Actor = { id: 'host', name: 'Ada', kind: 'human' };
const guest: Actor = { id: 'guest', name: 'Sam', kind: 'human' };
const FILE = 'file:main';

type Change = [t: number, actor: Actor, change: (doc: Y.Doc) => void];

/** Record changes the way a room does, one segment per group, and load them back. */
async function record(groups: Change[][], missing: number[] = []) {
  const doc = new Y.Doc();
  const files: Uint8Array[] = [];
  const segments: StreamMeta['segments'] = [];
  for (const [seq, changes] of groups.entries()) {
    const snapshot = yjsDocKind.encodeSnapshot(doc);
    const records = changes.map(([t, actor, change]): RecordEntry => {
      const before = Y.encodeStateVector(doc);
      doc.transact(() => change(doc));
      return { t, actor, ...yjsDocKind.encodeRecord(Y.encodeStateAsUpdateV2(doc, before)) };
    });
    const { bytes, data } = await buildSegment({
      kind: yjsDocKind,
      stream: 'doc',
      seq,
      trust: 'server',
      snapshot,
      records,
    });
    files.push(bytes);
    segments.push({
      seq,
      startMs: data.startMs,
      endMs: data.endMs,
      records: records.length,
      bytes: bytes.length,
    } as StreamMeta['segments'][number]);
  }
  const streams: StreamMeta[] = [{ name: 'doc', kind: yjsDocKind.id, trust: 'server', segments }];
  return loadRecording('rec', streams, {
    fetchSegment: async (_, __, seq) =>
      missing.includes(seq) ? null : (files[seq] as Uint8Array<ArrayBuffer>),
  });
}

const insert =
  (at: number, text: string) =>
  (doc: Y.Doc): void =>
    doc.getText(FILE).insert(at, text);

async function at(replay: RoomReplay, t: number) {
  const result = await replay.seek(t);
  if (result.status !== 'ok') throw new Error(result.status);
  return { ...result.state, code: readCode(result.state.doc, 'main') };
}

describe('RoomReplay', () => {
  it('shows the code at any moment, forwards and backwards', async () => {
    const recording = await record([
      [
        [1000, host, insert(0, 'def solve():')],
        [2000, guest, insert(12, '\n  pass')],
      ],
      [[9000, guest, (doc) => doc.getText(FILE).delete(15, 4)]],
    ]);
    expect(recording.times).toEqual([1000, 2000, 9000]);
    const replay = new RoomReplay(recording);
    expect((await at(replay, 1500)).code).toBe('def solve():');
    expect((await at(replay, 9000)).code).toBe('def solve():\n  ');
    expect((await at(replay, 2000)).code).toBe('def solve():\n  pass');
  });

  it('knows who just typed what, and where it is now', async () => {
    const replay = new RoomReplay(
      await record([
        [
          [500, host, insert(0, '!')],
          [1000, guest, insert(0, 'world')],
          [2000, host, insert(0, 'hello ')],
          [3000, guest, (doc) => doc.getText(FILE).delete(6, 2)],
          [4000, guest, insert(9, 's')],
        ],
      ])
    );
    const { code, recentEdits } = await at(replay, 4000);
    expect(
      recentEdits.map(({ from, to, actor, t }) => [code.slice(from, to), actor.name, t])
    ).toEqual([
      ['rld', 'Sam', 1000],
      ['hello ', 'Ada', 2000],
      ['', 'Sam', 3000],
      ['s', 'Sam', 4000],
    ]);
    expect((await at(replay, 1000)).recentEdits).toHaveLength(1);
  });

  it('says when a part is missing, and carries on after it', async () => {
    const replay = new RoomReplay(
      await record(
        [
          [[1000, host, insert(0, 'a')]],
          [[2000, host, insert(1, 'b')]],
          [[3000, host, insert(2, 'c')]],
        ],
        [1]
      )
    );
    expect(await replay.seek(2500)).toMatchObject({ status: 'gap' });
    expect((await at(replay, 3000)).code).toBe('abc');
  });

  it('has nothing to show for an empty recording, without failing', async () => {
    const replay = new RoomReplay(await loadRecording('rec', []));
    expect((await replay.seek(0)).status).not.toBe('superseded');
  });
});

describe('reading a room', () => {
  it('finds files by path, whatever else is in there', () => {
    const doc = new Y.Doc();
    const fs = doc.getMap('fs');
    const add = (id: string, name: string, type: string, parentId: string | null) =>
      fs.set(id, { id, name, type, parentId });
    add('src', 'src', 'folder', null);
    add('main', 'main.py', 'file', 'src');
    add('loop', 'loop.py', 'file', 'loop');
    fs.set('junk', 5);
    const files = readFiles(doc);
    expect(files.map((f) => f.id).sort()).toEqual(['loop', 'main']);
    expect(files.find((f) => f.id === 'main')?.path).toBe('src/main.py');
  });

  it("doesn't trust what browsers wrote", () => {
    const doc = new Y.Doc();
    doc.getArray('ai_chat_messages').push([null, { role: 'system', content: 5 }]);
    doc.getArray('executionHistory').push(['nope']);
    doc.getArray('tracked-users').push([{ id: 'guest', color: 'red;background:url(//evil)' }, 7]);
    expect(readChat(doc).map(({ id, role, content }) => [id, role, content])).toEqual([
      ['0', 'assistant', ''],
      ['1', 'assistant', ''],
    ]);
    expect(readOutput(doc)).toMatchObject({ stdout: '', stderr: '' });
    expect(colorOf(readColors(doc), guest)).toMatch(/^(#|hsl|rgb)/);
  });
});
