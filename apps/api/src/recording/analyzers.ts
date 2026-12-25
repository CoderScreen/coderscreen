import {
  type Actor,
  type Analyzer,
  describeEvent,
  type KnownEvent,
  type Marker,
  type SessionEvent,
} from '@coderscreen/recording';
import type { EditorTextRecord, EditorTexts } from '@coderscreen/recording/editor-texts';
import * as Y from 'yjs';

/** Who took part, and a timeline marker for every event. */
function eventsAnalyzer(): Analyzer {
  const markers: Marker[] = [];
  const people = new Map<string, string | undefined>();
  return {
    id: 'events',
    version: 1,
    record(stream, entry, decoded) {
      if (stream.kind !== 'events@1') return;
      const event = decoded as SessionEvent;
      if (event.type === 'join') people.set(entry.actor.id, entry.actor.name);
      markers.push({
        t: entry.t,
        type: event.type,
        label: describeEvent(event, entry.actor.name),
        stream: stream.name,
        actorId: entry.actor.id,
      });
    },
    finish: () => ({
      data: { people: [...people].map(([actorId, name]) => ({ actorId, name })) },
      markers,
    }),
  };
}

// Both come from people's browsers, so nothing about their shape is certain.
type ExecOutput = { success?: unknown; exitCode?: unknown } | null;
type ChatMessage = { role?: unknown; content?: unknown } | null;

const isCodeFile = (doc: Y.Doc, type: unknown) => {
  for (const [key, value] of doc.share) if (value === type) return key.startsWith('file:');
  return false;
};

/**
 * Facts from an interview room's document: code runs, AI prompts, the end of
 * the interview, and how much each person typed into the code files.
 */
function roomDocAnalyzer(): Analyzer {
  const markers: Marker[] = [];
  const pending: Omit<Marker, 't'>[] = [];
  const typing = new Map<string, { name?: string; chars: number }>();
  let runs = 0;
  let aiPrompts = 0;

  const attach = (doc: Y.Doc) => {
    doc.getArray<ExecOutput>('executionHistory').observe((event) => {
      for (const item of event.changes.added) {
        for (const run of item.content.getContent() as ExecOutput[]) {
          runs++;
          pending.push({
            type: 'run',
            label: run?.success ? 'Ran the code' : `Run failed (exit code ${run?.exitCode ?? '?'})`,
          });
        }
      }
    });
    doc.getArray<ChatMessage>('ai_chat_messages').observe((event) => {
      for (const item of event.changes.added) {
        for (const message of item.content.getContent() as ChatMessage[]) {
          if (message?.role !== 'user') continue;
          aiPrompts++;
          const text = String(message.content ?? '')
            .trim()
            .replace(/\s+/g, ' ');
          pending.push({
            type: 'ai_prompt',
            label: `Asked the AI: ${text.length > 80 ? `${text.slice(0, 77)}...` : text}`,
          });
        }
      }
    });
    doc.getText('status').observe((event) => {
      if (event.target.toString() === 'completed') {
        pending.push({ type: 'ended', label: 'Interview ended' });
      }
    });
    doc.on('afterTransaction', (transaction: Y.Transaction) => {
      const actor = transaction.origin as Actor | null;
      if (!actor || typeof actor !== 'object' || actor.kind === 'system') return;
      // Read from the inserted items, not text events: a replayed document
      // doesn't know its files are text until something asks for them.
      for (const [client, clock] of transaction.afterState) {
        const before = transaction.beforeState.get(client) ?? 0;
        const structs = doc.store.clients.get(client);
        if (clock === before || !structs) continue;
        for (const item of structs.slice(Y.findIndexSS(structs, before))) {
          if (!(item instanceof Y.Item) || !(item.content instanceof Y.ContentString)) continue;
          if (!isCodeFile(doc, item.parent)) continue;
          const entry = typing.get(actor.id) ?? { name: actor.name, chars: 0 };
          entry.chars += item.content.str.length;
          typing.set(actor.id, entry);
        }
      }
    });
  };

  return {
    id: 'room',
    version: 1,
    startStream(stream, state) {
      if (stream.kind === 'yjs-doc@1') attach(state as Y.Doc);
    },
    record(stream, entry) {
      if (stream.kind !== 'yjs-doc@1' || pending.length === 0) return;
      for (const marker of pending.splice(0)) {
        markers.push({ ...marker, t: entry.t, stream: stream.name, actorId: entry.actor.id });
      }
    },
    finish: () => ({
      data: {
        runs,
        aiPrompts,
        typing: [...typing.entries()].map(([actorId, v]) => ({ actorId, ...v })),
      },
      markers,
    }),
  };
}

export const roomAnalyzers = (): Analyzer[] => [eventsAnalyzer(), roomDocAnalyzer()];

// Edits closer together than this count as working on the question.
const ACTIVE_GAP_MS = 60 * 1000;
// Reloading the page looks like leaving the tab and joining again, and moving
// between two of the assessment's own tabs hides one just before showing the other.
const RELOAD_MS = 10 * 1000;
const TAB_CHANGE_MS = 1000;

const questionOf = (key: string) => key.slice(0, key.lastIndexOf(':'));

/** Pastes, time away from the tab, test runs, and time spent on each question. */
function assessmentAnalyzer(endMs: number | null): Analyzer {
  const pastes = { count: 0, chars: 0, largest: 0 };
  const away = { count: 0, ms: 0 };
  const questions = new Map<string, { activeMs: number; edits: number }>();
  let runs = 0;
  let submits = 0;
  // The candidate is away when none of the assessment's tabs is showing.
  const showing = new Set<number>();
  let leftAt: number | null = null;
  let lastEdit: { question: string; t: number } | null = null;

  return {
    id: 'assessment',
    version: 1,
    record(stream, { t }, decoded) {
      if (stream.kind === 'editor-texts@1') {
        const record = decoded as EditorTextRecord;
        // A set is the page loading code, not the candidate writing it.
        if (record.op === 'set') return;
        const question = questionOf(record.key);
        const stats = questions.get(question) ?? { activeMs: 0, edits: 0 };
        stats.edits++;
        if (lastEdit?.question === question && t - lastEdit.t <= ACTIVE_GAP_MS) {
          stats.activeMs += t - lastEdit.t;
        }
        questions.set(question, stats);
        lastEdit = { question, t };
        return;
      }
      if (stream.kind !== 'events@1') return;
      const event = decoded as KnownEvent & { tab?: number };
      const tab = event.tab ?? 0;
      if (event.type === 'paste') {
        pastes.count++;
        pastes.chars += event.chars;
        pastes.largest = Math.max(pastes.largest, event.chars);
      } else if (event.type === 'blur') {
        showing.delete(tab);
        if (showing.size === 0) leftAt ??= t;
      } else if (event.type === 'focus' || event.type === 'join') {
        const ignore = event.type === 'join' ? RELOAD_MS : TAB_CHANGE_MS;
        if (leftAt !== null && t - leftAt >= ignore) {
          away.count++;
          away.ms += t - leftAt;
        }
        leftAt = null;
        showing.add(tab);
      } else if (event.type === 'run') {
        runs++;
      } else if (event.type === 'submit_question') {
        submits++;
      }
    },
    finish: () => {
      // Left and never came back.
      if (leftAt !== null) {
        away.count++;
        away.ms += Math.max(0, (endMs ?? leftAt) - leftAt);
      }
      return { data: { pastes, away, runs, submits, questions: Object.fromEntries(questions) } };
    },
  };
}

/**
 * Checks that the code autosave kept for each question shows up in the
 * recording. Not only as its last state: edits made in the final seconds can
 * be recorded after the last save.
 */
function savedCodeCheck(savedCode: Map<string, string>, problems: { type: string }[]): Analyzer {
  const missing = new Map(savedCode);
  return {
    id: 'saved-code',
    version: 1,
    record(stream, _, decoded, state) {
      if (stream.kind !== 'editor-texts@1') return;
      const { key } = decoded as EditorTextRecord;
      const question = questionOf(key);
      if (missing.get(question) === (state as EditorTexts).get(key)) missing.delete(question);
    },
    finish: () => {
      for (const questionId of missing.keys()) {
        problems.push({ type: 'saved_code_not_recorded', questionId } as { type: string });
      }
      return { data: { missing: [...missing.keys()] } };
    },
  };
}

export const assessmentAnalyzers = (
  savedCode: Map<string, string>,
  endMs: number | null,
  problems: { type: string }[]
): Analyzer[] => [eventsAnalyzer(), assessmentAnalyzer(endMs), savedCodeCheck(savedCode, problems)];
