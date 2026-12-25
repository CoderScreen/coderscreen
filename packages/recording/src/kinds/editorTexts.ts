import { decodeJson, encodeJson, sha256Hex } from '../bytes';
import { registerKind, type StreamKind, UnknownRecordTypeError } from '../kinds';

/**
 * A set of plain-text buffers (one per question and language, for example),
 * recorded as whole-text sets and single-range edits. The product decides
 * what a key means.
 */
export type EditorTexts = Map<string, string>;

export type EditorTextRecord =
  | { op: 'set'; key: string; text: string }
  | { op: 'edit'; key: string; from: number; to: number; insert: string };

const SET = 0;
const EDIT = 1;

const isOffset = (value: unknown): value is number =>
  Number.isSafeInteger(value) && Number(value) >= 0;

export const editorTextsKind: StreamKind<EditorTexts, EditorTextRecord> = {
  id: 'editor-texts@1',
  create: () => new Map(),
  encodeSnapshot: (texts) => encodeJson([...texts]),
  loadSnapshot: (bytes) =>
    new Map(bytes.byteLength > 0 ? decodeJson<[string, string][]>(bytes) : []),
  encodeRecord: (record) => {
    if (record.op === 'set') {
      return { type: SET, payload: encodeJson([record.key, record.text]) };
    }
    return {
      type: EDIT,
      payload: encodeJson([record.key, record.from, record.to, record.insert]),
    };
  },
  decodeRecord: (type, payload) => {
    if (type !== SET && type !== EDIT) throw new UnknownRecordTypeError('editor-texts@1', type);
    const fields = decodeJson<unknown>(payload);
    if (!Array.isArray(fields)) throw new Error('Invalid editor record');
    if (type === SET) {
      const [key, text]: unknown[] = fields;
      if (typeof key !== 'string' || typeof text !== 'string')
        throw new Error('Invalid set record');
      return { op: 'set', key, text };
    }
    const [key, from, to, insert]: unknown[] = fields;
    if (
      typeof key !== 'string' ||
      typeof insert !== 'string' ||
      !isOffset(from) ||
      !isOffset(to) ||
      from > to
    ) {
      throw new Error('Invalid edit record');
    }
    return { op: 'edit', key, from, to, insert };
  },
  apply: (texts, record) => {
    if (record.op === 'set') {
      texts.set(record.key, record.text);
    } else {
      const current = texts.get(record.key) ?? '';
      texts.set(
        record.key,
        current.slice(0, record.from) + record.insert + current.slice(record.to)
      );
    }
    return texts;
  },
  fingerprint: (texts) =>
    sha256Hex(encodeJson([...texts.keys()].sort().map((key) => [key, texts.get(key)]))),
};

/**
 * The single edit that turns `prev` into `next`: the common prefix and suffix
 * stay, the middle is replaced. Typing, deleting and pasting are all one
 * range, so this records them exactly. Null when nothing changed.
 */
export function diffText(
  prev: string,
  next: string
): { from: number; to: number; insert: string } | null {
  if (prev === next) return null;
  let start = 0;
  const maxStart = Math.min(prev.length, next.length);
  while (start < maxStart && prev.charCodeAt(start) === next.charCodeAt(start)) start++;

  let endPrev = prev.length;
  let endNext = next.length;
  while (
    endPrev > start &&
    endNext > start &&
    prev.charCodeAt(endPrev - 1) === next.charCodeAt(endNext - 1)
  ) {
    endPrev--;
    endNext--;
  }
  return { from: start, to: endPrev, insert: next.slice(start, endNext) };
}

registerKind(editorTextsKind);
