import { decodeJson, encodeJson } from '../bytes';
import { registerKind, type StreamKind, UnknownRecordTypeError } from '../kinds';

/**
 * Discrete things that happened: joins, runs, pastes, tab switches, notes.
 * There's no state to rebuild, so snapshots are empty.
 */
export interface SessionEvent {
  type: string;
  [key: string]: unknown;
}

const EVENT = 0;

export const eventsKind: StreamKind<null, SessionEvent> = {
  id: 'events@1',
  create: () => null,
  encodeSnapshot: () => new Uint8Array(),
  loadSnapshot: () => null,
  encodeRecord: (event) => ({ type: EVENT, payload: encodeJson(event) }),
  decodeRecord: (type, payload) => {
    if (type !== EVENT) throw new UnknownRecordTypeError('events@1', type);
    const event = decodeJson<unknown>(payload);
    if (!isValidEvent(event)) throw new Error('Invalid event');
    return event;
  },
  apply: (state) => state,
  fingerprint: async () => '',
};

registerKind(eventsKind);

/** Events the products write today. Readers ignore types they don't know. */
export type KnownEvent =
  | { type: 'join' }
  | { type: 'leave' }
  | { type: 'paste'; key?: string; chars: number }
  | { type: 'blur' }
  | { type: 'focus' }
  | { type: 'question'; questionId: string; title?: string }
  | { type: 'language'; language: string }
  | { type: 'reset'; key: string }
  | { type: 'run'; questionId?: string; passed?: number; total?: number }
  | { type: 'submit_question'; questionId: string; passed?: number; total?: number }
  | { type: 'submit' };

type Field = 'string' | 'number' | 'string?' | 'number?';

const EVENT_FIELDS: Record<KnownEvent['type'], Record<string, Field>> = {
  join: {},
  leave: {},
  paste: { key: 'string?', chars: 'number' },
  blur: {},
  focus: {},
  question: { questionId: 'string', title: 'string?' },
  language: { language: 'string' },
  reset: { key: 'string' },
  run: { questionId: 'string?', passed: 'number?', total: 'number?' },
  submit_question: { questionId: 'string', passed: 'number?', total: 'number?' },
  submit: {},
};
const FIELDS_BY_TYPE = new Map(Object.entries(EVENT_FIELDS));

/** Any object with a `type` is an event; for the types we know, the fields must fit too. */
function isValidEvent(value: unknown): value is SessionEvent {
  if (typeof value !== 'object' || value === null) return false;
  const event = value as Record<string, unknown>;
  if (typeof event.type !== 'string') return false;
  return Object.entries(FIELDS_BY_TYPE.get(event.type) ?? {}).every(([name, field]) => {
    const fieldValue = event[name];
    if (fieldValue === undefined) return field.endsWith('?');
    if (field.startsWith('string')) return typeof fieldValue === 'string';
    return Number.isFinite(fieldValue) && Number(fieldValue) >= 0;
  });
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** A short label for the timeline, in plain words. */
export function describeEvent(event: SessionEvent, actorName?: string): string {
  const who = actorName ?? 'Someone';
  const e = event as KnownEvent;
  switch (e.type) {
    case 'join':
      return `${who} joined`;
    case 'leave':
      return `${who} left`;
    case 'paste':
      return `Pasted ${plural(e.chars, 'character')}`;
    case 'blur':
      return 'Left the tab';
    case 'focus':
      return 'Came back to the tab';
    case 'question':
      return e.title ? `Opened ${e.title}` : 'Switched question';
    case 'language':
      return `Switched to ${e.language}`;
    case 'reset':
      return 'Reset to starter code';
    case 'run':
      return e.total ? `Ran tests: ${e.passed ?? 0}/${e.total} passed` : 'Ran code';
    case 'submit_question':
      return e.total ? `Submitted: ${e.passed ?? 0}/${e.total} passed` : 'Submitted an answer';
    case 'submit':
      return 'Submitted the assessment';
    default:
      return event.type;
  }
}
