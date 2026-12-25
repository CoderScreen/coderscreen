import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { eventsKind, type SessionEvent } from '../src';
import { diffText, type EditorTextRecord, editorTextsKind } from '../src/kinds/editorTexts';
import { yjsDocKind } from '../src/kinds/yjsDoc';
import { streamKindContract } from './contract';
import { alice, bob, rng } from './helpers';

const T0 = 1_765_000_000_000;

/** Two people typing into two files, with deletes, cursor jumps and a file rename. */
function yjsSession(seed: number) {
  const random = rng(seed);
  const server = new Y.Doc();
  server.getText('file:a').insert(0, 'def main():\n    pass\n');
  server.getMap('fs').set('a', { type: 'file', name: 'main.py' });
  const initial = new Y.Doc();
  Y.applyUpdateV2(initial, Y.encodeStateAsUpdateV2(server));

  const clients = [alice, bob].map((actor) => {
    const doc = new Y.Doc();
    Y.applyUpdateV2(doc, Y.encodeStateAsUpdateV2(server));
    return { actor, doc };
  });

  const steps: Array<{ t: number; actor: typeof alice; record: Uint8Array }> = [];
  let t = T0;
  for (let i = 0; i < 400; i++) {
    const { actor, doc } = clients[Math.floor(random() * clients.length)];
    let captured: Uint8Array | null = null;
    const capture = (update: Uint8Array) => {
      captured = update;
    };
    doc.on('updateV2', capture);
    const text = doc.getText(random() < 0.8 ? 'file:a' : 'file:b');
    if (random() < 0.2 && text.length > 0) {
      const at = Math.floor(random() * text.length);
      text.delete(at, Math.min(3, text.length - at));
    } else if (random() < 0.02) {
      doc.getMap('fs').set('a', { type: 'file', name: `renamed${i}.py` });
    } else {
      text.insert(Math.floor(random() * (text.length + 1)), 'xyz '[i % 4]);
    }
    doc.off('updateV2', capture);
    const update = captured as Uint8Array | null;
    if (!update) continue;
    // The server applies each update and relays it to the other client.
    Y.applyUpdateV2(server, update);
    for (const other of clients) if (other.doc !== doc) Y.applyUpdateV2(other.doc, update);
    t += Math.floor(random() * 4000);
    steps.push({ t, actor, record: update });
  }
  return { initial, steps, server };
}

function editorSession(seed: number) {
  const random = rng(seed);
  const steps: Array<{ t: number; actor: typeof alice; record: EditorTextRecord }> = [];
  const texts: Record<string, string> = {};
  let t = T0;
  for (let i = 0; i < 300; i++) {
    const key = random() < 0.7 ? 'q1:python' : 'q2:written';
    const current = texts[key] ?? '';
    t += Math.floor(random() * 3000);
    if (current === '' || random() < 0.03) {
      const text = `starter ${i}\n`;
      texts[key] = text;
      steps.push({ t, actor: alice, record: { op: 'set', key, text } });
      continue;
    }
    const at = Math.floor(random() * current.length);
    const next =
      random() < 0.2
        ? current.slice(0, at) + current.slice(at + 2)
        : current.slice(0, at) + 'ab\n'[i % 3] + current.slice(at);
    const edit = diffText(current, next);
    if (!edit) continue;
    texts[key] = next;
    steps.push({ t, actor: alice, record: { op: 'edit', key, ...edit } });
  }
  return { initial: new Map(), steps };
}

function eventSession(seed: number) {
  const random = rng(seed);
  const steps: Array<{ t: number; actor: typeof alice; record: SessionEvent }> = [];
  let t = T0;
  for (let i = 0; i < 200; i++) {
    t += Math.floor(random() * 5000);
    steps.push({ t, actor: alice, record: { type: random() < 0.5 ? 'blur' : 'run', i } });
  }
  return { initial: null, steps };
}

streamKindContract(yjsDocKind, (seed) => yjsSession(seed));
streamKindContract(editorTextsKind, editorSession);
streamKindContract(eventsKind, eventSession);

describe('yjs-doc@1', () => {
  it('fingerprints equal states equally, however the doc was built', async () => {
    const { initial, steps, server } = yjsSession(7);
    const replayed = yjsDocKind.loadSnapshot(yjsDocKind.encodeSnapshot(initial));
    for (const step of steps) yjsDocKind.apply(replayed, step.record, step.actor);
    expect(yjsDocKind.isIncomplete?.(replayed)).toBe(false);
    expect(await yjsDocKind.fingerprint(replayed)).toBe(await yjsDocKind.fingerprint(server));
    expect(replayed.getText('file:a').toString()).toBe(server.getText('file:a').toString());
  });

  it('notices a lost update', async () => {
    const { initial, steps, server } = yjsSession(8);
    const replayed = yjsDocKind.loadSnapshot(yjsDocKind.encodeSnapshot(initial));
    steps.forEach((step, i) => {
      if (i !== 10) yjsDocKind.apply(replayed, step.record, step.actor);
    });
    expect(await yjsDocKind.fingerprint(replayed)).not.toBe(await yjsDocKind.fingerprint(server));
  });
});

describe('diffText', () => {
  it('turns any text into any other with one edit', () => {
    const random = rng(9);
    const pick = () =>
      Array.from(
        { length: Math.floor(random() * 12) },
        () => 'ab\n'[Math.floor(random() * 3)]
      ).join('');
    for (let i = 0; i < 2000; i++) {
      const prev = pick();
      const next = pick();
      const edit = diffText(prev, next);
      if (prev === next) {
        expect(edit).toBeNull();
        continue;
      }
      expect(edit).not.toBeNull();
      if (!edit) continue;
      expect(prev.slice(0, edit.from) + edit.insert + prev.slice(edit.to)).toBe(next);
    }
  });

  it('records a paste as a single insert', () => {
    expect(diffText('ab', 'aXYZb')).toEqual({ from: 1, to: 1, insert: 'XYZ' });
  });
});
