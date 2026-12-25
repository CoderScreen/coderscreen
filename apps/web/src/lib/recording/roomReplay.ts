import { type Actor, type SeekResult, StreamCursor, type StreamMeta } from '@coderscreen/recording';
import { yjsDocKind } from '@coderscreen/recording/yjs-doc';
import { yXmlFragmentToProsemirrorJSON } from 'y-prosemirror';
import * as Y from 'yjs';
import type { ChatMessage } from '@/query/realtime/chat.query';
import type { ExecOutput } from '@/query/realtime/execution.query';
import { FS_MAP_KEY, getFileKey } from '@/query/realtime/multi-file/docUtils';
import { getRandomColor } from '@/query/realtime/utils';
import type { LoadedRecording } from './segments';

/** Text someone just wrote, for highlighting it. `from === to` for a deletion. */
export interface RecentEdit {
  fileId: string;
  from: number;
  to: number;
  actor: Actor;
  t: number;
}

export interface RoomMoment {
  /** The room's document at this moment. Changes in place: watch `version`. */
  doc: Y.Doc;
  version: number;
  recentEdits: RecentEdit[];
}

export type RoomSeek = SeekResult<RoomMoment>;

const MAX_RECENT_EDITS = 100;
const FILE_PREFIX = getFileKey('');

type Delta = Y.YTextEvent['delta'];

/** Where a position ends up after a change. Text inserted right at it goes after it if `sticky`. */
function movePosition(position: number, delta: Delta, sticky: boolean): number {
  let index = 0;
  let moved = position;
  for (const op of delta) {
    if (index > moved || (sticky && index === moved)) break;
    if (op.retain) index += op.retain;
    else if (op.delete) moved -= Math.min(op.delete, moved - index);
    else if (typeof op.insert === 'string') {
      moved += op.insert.length;
      index += op.insert.length;
    }
  }
  return moved;
}

/** Replays an interview room: its document at any moment, and what was just typed. */
export class RoomReplay {
  private readonly cursor: StreamCursor<Y.Doc>;
  private readonly watched = new Set<string>();
  private edits: RecentEdit[] = [];
  private version = 0;

  constructor(recording: LoadedRecording) {
    const meta: StreamMeta = recording.streams.find((s) => s.name === 'doc') ?? {
      name: 'doc',
      kind: yjsDocKind.id,
      trust: 'server',
      segments: [],
    };
    this.cursor = new StreamCursor(yjsDocKind, meta, async (seq) => recording.segment('doc', seq), {
      start: (doc) => {
        this.edits = [];
        this.watched.clear();
        this.version++;
        this.watchFiles(doc);
      },
      apply: (entry, _, doc) => {
        this.version++;
        for (const edit of this.edits) if (edit.t === 0) edit.t = entry.t;
        this.watchFiles(doc);
      },
    });
  }

  async seek(t: number): Promise<RoomSeek> {
    const result = await this.cursor.seek(t);
    if (result.status !== 'ok') return result;
    return {
      status: 'ok',
      state: { doc: result.state, version: this.version, recentEdits: [...this.edits] },
    };
  }

  /** A file is only known to be text once something asks for it as text. */
  private watchFiles(doc: Y.Doc) {
    for (const key of doc.share.keys()) {
      if (!key.startsWith(FILE_PREFIX) || this.watched.has(key)) continue;
      this.watched.add(key);
      const fileId = key.slice(FILE_PREFIX.length);
      doc.getText(key).observe((event) => this.noteEdit(fileId, event));
    }
  }

  private noteEdit(fileId: string, event: Y.YTextEvent) {
    const { delta } = event;
    this.edits = this.edits.map((edit) => {
      if (edit.fileId !== fileId) return edit;
      const to = movePosition(edit.to, delta, true);
      return { ...edit, from: Math.min(to, movePosition(edit.from, delta, false)), to };
    });
    const actor = event.transaction.origin as Actor | null;
    if (!actor || actor.kind === 'system') return;
    let index = 0;
    for (const op of delta) {
      const length = typeof op.insert === 'string' ? op.insert.length : 0;
      // The time is filled in once the change has been applied.
      if (length > 0 || op.delete) {
        this.edits.push({ fileId, from: index, to: index + length, actor, t: 0 });
      }
      index += op.retain ?? length;
    }
    this.edits = this.edits.slice(-MAX_RECENT_EDITS);
  }
}

// Everything below was written by people's browsers, guests included, so none
// of it can be trusted to have the right shape.

const asObject = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
const asString = (value: unknown): string => (typeof value === 'string' ? value : '');

export interface ReplayFile {
  id: string;
  path: string;
}

export function readFiles(doc: Y.Doc): ReplayFile[] {
  const entries = doc.getMap(FS_MAP_KEY);
  const pathOf = (id: string): string => {
    const names: string[] = [];
    let current: string | null = id;
    // Stops at a folder that (somehow) contains itself.
    for (let depth = 0; current && depth < 50; depth++) {
      const entry = asObject(entries.get(current));
      names.unshift(asString(entry.name));
      current = asString(entry.parentId) || null;
    }
    return names.join('/');
  };
  return [...entries.keys()]
    .filter((id) => asObject(entries.get(id)).type === 'file')
    .map((id) => ({ id, path: pathOf(id) }))
    .sort((a, b) => a.path.localeCompare(b.path));
}

export const readCode = (doc: Y.Doc, fileId: string) => doc.getText(getFileKey(fileId)).toString();

export const readLanguage = (doc: Y.Doc) => doc.getText('language').toString();

export function readOutput(doc: Y.Doc): ExecOutput | null {
  const runs = doc.getArray('executionHistory');
  if (runs.length === 0) return null;
  const run = asObject(runs.get(runs.length - 1));
  return {
    ...(run as unknown as ExecOutput),
    stdout: asString(run.stdout),
    stderr: asString(run.stderr),
  };
}

export function readChat(doc: Y.Doc): ChatMessage[] {
  return doc.getArray('ai_chat_messages').map((value, i) => {
    const message = asObject(value);
    return {
      ...(message as unknown as ChatMessage),
      id: asString(message.id) || String(i),
      role: message.role === 'user' ? 'user' : 'assistant',
      content: asString(message.content),
    };
  });
}

export const readInstructions = (doc: Y.Doc) =>
  yXmlFragmentToProsemirrorJSON(doc.getXmlFragment('instructions'));

/** The color each person had in the room. */
export function readColors(doc: Y.Doc): Map<string, string> {
  const colors = new Map<string, string>();
  for (const value of doc.getArray('tracked-users')) {
    const { id, color } = asObject(value);
    // It ends up in a style attribute.
    if (/^#[0-9a-f]{6}$/i.test(asString(color))) colors.set(asString(id), asString(color));
  }
  return colors;
}

export const colorOf = (colors: Map<string, string>, actor: Actor) =>
  colors.get(actor.id) ?? getRandomColor(actor.id);
