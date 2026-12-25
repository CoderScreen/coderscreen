import { Timeline } from './timeline';

export const SPEEDS = [1, 2, 4, 8] as const;
export type Speed = (typeof SPEEDS)[number];

const SKIP_IDLE_PAUSE_MS = 20 * 1000;
// Even without skipping, nobody wants to sit through this.
const MAX_PAUSE_MS = 5 * 60 * 1000;

export interface PlayerState {
  /** The moment being shown, in the time it was recorded. */
  t: number;
  /** The same moment on the timeline. */
  position: number;
  playing: boolean;
  speed: Speed;
  skipIdle: boolean;
  timeline: Timeline;
}

/**
 * The clock of a recording: what moment is showing, and how it moves. Knows
 * nothing about what is being played or how it looks.
 */
export class Player {
  private state: PlayerState;
  private readonly listeners = new Set<() => void>();
  private lastTick: number | null = null;

  constructor(private readonly times: number[]) {
    const timeline = new Timeline(times, SKIP_IDLE_PAUSE_MS);
    this.state = {
      t: timeline.startMs,
      position: 0,
      playing: false,
      speed: 1,
      skipIdle: true,
      timeline,
    };
  }

  getState = (): PlayerState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  play() {
    this.lastTick = null;
    const { position, timeline } = this.state;
    // Playing again from the end starts over.
    if (position >= timeline.duration) this.seekPosition(0);
    this.set({ playing: timeline.duration > 0 });
  }

  pause() {
    this.set({ playing: false });
  }

  toggle() {
    if (this.state.playing) this.pause();
    else this.play();
  }

  /** Go to when something happened. */
  seek(t: number) {
    const { timeline } = this.state;
    const clamped = Math.min(timeline.endMs, Math.max(timeline.startMs, t));
    this.set({ t: clamped, position: timeline.toPosition(clamped) });
  }

  /** Go to a place on the timeline. */
  seekPosition(position: number) {
    const { timeline } = this.state;
    const clamped = Math.min(timeline.duration, Math.max(0, position));
    this.set({ t: timeline.toTime(clamped), position: clamped });
  }

  skip(ms: number) {
    this.seekPosition(this.state.position + ms);
  }

  setSpeed(speed: Speed) {
    this.set({ speed });
  }

  setSkipIdle(skipIdle: boolean) {
    const timeline = new Timeline(this.times, skipIdle ? SKIP_IDLE_PAUSE_MS : MAX_PAUSE_MS);
    this.set({ skipIdle, timeline, position: timeline.toPosition(this.state.t) });
  }

  /** Move on by the real time since the last call. Call it every frame while playing. */
  tick(now: number) {
    const elapsed = this.lastTick === null ? 0 : now - this.lastTick;
    this.lastTick = now;
    const { playing, position, speed, timeline } = this.state;
    if (!playing || elapsed <= 0) return;
    this.seekPosition(position + elapsed * speed);
    if (this.state.position >= timeline.duration) this.pause();
  }

  private set(change: Partial<PlayerState>) {
    this.state = { ...this.state, ...change };
    for (const listener of this.listeners) listener();
  }
}
