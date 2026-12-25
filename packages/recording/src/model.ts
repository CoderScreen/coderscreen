/**
 * How far a stream's data can be trusted. Set by the path the data arrived
 * through, never by the data itself.
 * - server: we saw it happen (a room's Durable Object, our own services)
 * - client: a browser page we serve reported it
 * - self_reported: it came from the candidate's own machine
 */
export type Trust = 'server' | 'client' | 'self_reported';

export type ActorKind = 'human' | 'agent' | 'system';

export interface Actor {
  id: string;
  kind: ActorKind;
  name?: string;
  role?: string;
  /** For agents: which agent and model. */
  model?: string;
}

export const SYSTEM_ACTOR: Actor = { id: 'system', kind: 'system', name: 'System' };

/** One encoded change in a stream. `type` and `payload` are defined by the stream's kind. */
export interface RecordEntry {
  /** Epoch milliseconds. */
  t: number;
  type: number;
  actor: Actor;
  payload: Uint8Array;
}

export interface SegmentData {
  formatVersion: number;
  kindId: string;
  stream: string;
  seq: number;
  startMs: number;
  endMs: number;
  trust: Trust;
  /** State at `startMs`, encoded by the kind. */
  snapshot: Uint8Array;
  records: RecordEntry[];
}

export interface SegmentInfo {
  seq: number;
  startMs: number;
  endMs: number;
  bytes: number;
  records: number;
}

export interface StreamMeta {
  name: string;
  kind: string;
  trust: Trust;
  segments: SegmentInfo[];
  /** Fingerprint of the replayed final state, set when the recording is finalized. */
  finalHash?: string;
}

export interface Marker {
  t: number;
  /** For example `run`, `paste`, `blur`, `ai_prompt`, `join`. */
  type: string;
  label?: string;
  stream?: string;
  actorId?: string;
  data?: Record<string, unknown>;
}

export interface WorkSession {
  startMs: number;
  endMs: number;
  activeMs: number;
}

/** Written next to the segments when a recording is finalized. Can always be rebuilt. */
export interface RecordingIndex {
  formatVersion: number;
  recordingId: string;
  startedAt: number;
  endedAt: number;
  activeMs: number;
  sessions: WorkSession[];
  markers: Marker[];
  /** Someone whose details changed is listed once per version, most recent last. */
  actors: Actor[];
}
