import {
  type Actor,
  type Analyzer,
  describeEvent,
  type Marker,
  type SessionEvent,
} from '@coderscreen/recording';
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
