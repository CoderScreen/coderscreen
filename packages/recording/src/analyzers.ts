import { getKind } from './kinds';
import type { Actor, Marker, RecordEntry, RecordingIndex, StreamMeta, WorkSession } from './model';
import { type ReplayIssue, replayStream, type SegmentSource } from './replay';

export interface AnalyzerResult {
  data: unknown;
  markers?: Marker[];
}

/**
 * Turns a replay into facts for the summary and markers for the timeline.
 * Results are stored per analyzer and version, so a new analyzer (or a new
 * version of one) can be run over old recordings without touching the rest.
 */
export interface Analyzer {
  id: string;
  version: number;
  /** A stream's replay is starting (or restarting after a gap) from `state`. */
  startStream?(stream: StreamMeta, state: unknown): void;
  /** Called after `entry` has been applied to `state`. */
  record?(stream: StreamMeta, entry: RecordEntry, decoded: unknown, state: unknown): void;
  finish(): AnalyzerResult;
}

export interface AnalysisResult {
  summary: Record<string, { version: number; data: unknown }>;
  index: Omit<RecordingIndex, 'recordingId'>;
  /** Final state per stream, for product checks against what was saved. */
  states: Record<string, unknown>;
  fingerprints: Record<string, string>;
  issues: Array<ReplayIssue | { type: 'unknown_kind'; stream: string; kind: string }>;
}

// Activity with gaps shorter than this counts as working time.
const ACTIVE_GAP_MS = 60 * 1000;
// A gap longer than this starts a new work session.
const SESSION_GAP_MS = 30 * 60 * 1000;

export function computeSessions(times: number[]): {
  sessions: WorkSession[];
  activeMs: number;
} {
  const sorted = [...times].sort((a, b) => a - b);
  const sessions: WorkSession[] = [];
  let activeMs = 0;
  for (let i = 0; i < sorted.length; i++) {
    const t = sorted[i];
    const gap = i === 0 ? Number.POSITIVE_INFINITY : t - sorted[i - 1];
    if (gap > SESSION_GAP_MS) {
      sessions.push({ startMs: t, endMs: t, activeMs: 0 });
      continue;
    }
    const session = sessions[sessions.length - 1];
    session.endMs = t;
    if (gap <= ACTIVE_GAP_MS) {
      session.activeMs += gap;
      activeMs += gap;
    }
  }
  return { sessions, activeMs };
}

/** Replay every stream once, feeding all analyzers, and build the timeline index. */
export async function analyzeRecording(params: {
  streams: StreamMeta[];
  source: SegmentSource;
  analyzers: Analyzer[];
}): Promise<AnalysisResult> {
  const issues: AnalysisResult['issues'] = [];
  const states: Record<string, unknown> = {};
  const fingerprints: Record<string, string> = {};
  const activity: number[] = [];
  const actors = new Map<string, Actor>();
  let startedAt = Number.POSITIVE_INFINITY;
  let endedAt = 0;

  for (const stream of params.streams) {
    const kind = getKind(stream.kind);
    if (!kind) {
      issues.push({ type: 'unknown_kind', stream: stream.name, kind: stream.kind });
      continue;
    }
    for (const segment of stream.segments) {
      startedAt = Math.min(startedAt, segment.startMs);
      endedAt = Math.max(endedAt, segment.endMs);
    }
    const result = await replayStream({
      kind,
      meta: stream,
      source: params.source,
      onStart: (state) => {
        for (const analyzer of params.analyzers) analyzer.startStream?.(stream, state);
      },
      onRecord: (entry, decoded, state) => {
        if (entry.actor.kind !== 'system') activity.push(entry.t);
        const key = JSON.stringify(entry.actor);
        actors.delete(key);
        actors.set(key, entry.actor);
        for (const analyzer of params.analyzers) analyzer.record?.(stream, entry, decoded, state);
      },
    });
    issues.push(...result.issues);
    states[stream.name] = result.state;
    fingerprints[stream.name] = await kind.fingerprint(result.state);
  }

  const summary: AnalysisResult['summary'] = {};
  const markers: Marker[] = [];
  for (const analyzer of params.analyzers) {
    const result = analyzer.finish();
    summary[analyzer.id] = { version: analyzer.version, data: result.data };
    if (result.markers) markers.push(...result.markers);
  }
  markers.sort((a, b) => a.t - b.t);

  const { sessions, activeMs } = computeSessions(activity);
  const hasData = Number.isFinite(startedAt);
  return {
    summary,
    states,
    fingerprints,
    issues,
    index: {
      formatVersion: 1,
      startedAt: hasData ? startedAt : 0,
      endedAt: hasData ? endedAt : 0,
      activeMs,
      sessions,
      markers,
      actors: [...actors.values()],
    },
  };
}
