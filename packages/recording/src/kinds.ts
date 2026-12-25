import type { Actor } from './model';

/**
 * Everything the system knows about one type of stream data. Writers, readers,
 * verification and the player all go through it, so adding a kind never
 * touches the format or the other kinds.
 *
 * Kinds must not use platform APIs: the same code runs in Workers, Durable
 * Objects, the browser and Node.
 */
export interface StreamKind<State = unknown, Rec = unknown> {
  /** Name and version, for example `yjs-doc@1`. A new encoding means a new id. */
  id: string;
  create(): State;
  encodeSnapshot(state: State): Uint8Array;
  loadSnapshot(bytes: Uint8Array): State;
  encodeRecord(record: Rec): { type: number; payload: Uint8Array };
  /** Must throw on a payload it can't use: some of them come from candidates' browsers. */
  decodeRecord(type: number, payload: Uint8Array): Rec;
  /** May change `state` in place. Returns the new state. */
  apply(state: State, record: Rec, actor: Actor): State;
  /** True when the state is waiting on earlier records that never arrived. */
  isIncomplete?(state: State): boolean;
  /** Stable across machines: equal states give equal fingerprints. */
  fingerprint(state: State): Promise<string>;
}

export class UnknownRecordTypeError extends Error {
  constructor(kindId: string, type: number) {
    super(`Unknown record type ${type} for ${kindId}`);
  }
}

// biome-ignore lint/suspicious/noExplicitAny: the registry holds kinds of every state and record type
const kinds = new Map<string, StreamKind<any, any>>();

// biome-ignore lint/suspicious/noExplicitAny: see above
export function registerKind(kind: StreamKind<any, any>) {
  kinds.set(kind.id, kind);
}

/** Undefined for a kind this build doesn't know; callers skip that stream and report it. */
export function getKind(id: string): StreamKind | undefined {
  return kinds.get(id);
}
