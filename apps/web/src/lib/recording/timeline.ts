/** How much of a skipped pause is still shown, so it doesn't look like a glitch. */
const PAUSE_SHOWN_MS = 1000;

interface Run {
  startMs: number;
  endMs: number;
  /** Where the run starts on the timeline. */
  position: number;
}

/**
 * Maps when things happened to where they are on the player's timeline, with
 * every pause longer than `maxPauseMs` cut down to a second. A room is often
 * opened hours before the interview, so real time would be mostly empty.
 */
export class Timeline {
  private readonly runs: Run[] = [];
  readonly duration: number;

  /** `times` is when each change was made, in order. */
  constructor(times: number[], maxPauseMs: number) {
    let position = 0;
    for (const t of times) {
      const run = this.runs[this.runs.length - 1];
      if (run && t - run.endMs <= maxPauseMs) {
        run.endMs = Math.max(run.endMs, t);
        continue;
      }
      if (run) position = run.position + (run.endMs - run.startMs) + PAUSE_SHOWN_MS;
      this.runs.push({ startMs: t, endMs: t, position });
    }
    const last = this.runs[this.runs.length - 1];
    this.duration = last ? last.position + (last.endMs - last.startMs) : 0;
  }

  get startMs(): number {
    return this.runs[0]?.startMs ?? 0;
  }

  get endMs(): number {
    return this.runs[this.runs.length - 1]?.endMs ?? 0;
  }

  /** The pauses that were cut, and how long they really were. */
  get pauses(): { position: number; ms: number }[] {
    return this.runs.slice(1).map((run, i) => ({
      position: run.position,
      ms: run.startMs - this.runs[i].endMs,
    }));
  }

  toPosition(t: number): number {
    const run = this.find((r) => r.startMs <= t);
    if (!run) return 0;
    const shown = run.endMs - run.startMs + PAUSE_SHOWN_MS;
    return Math.min(this.duration, run.position + Math.min(Math.max(0, t - run.startMs), shown));
  }

  toTime(position: number): number {
    const run = this.find((r) => r.position <= position);
    if (!run) return this.startMs;
    return Math.min(this.endMs, run.startMs + (position - run.position));
  }

  /** The last run that matches. They're in order, so this is a binary search. */
  private find(matches: (run: Run) => boolean): Run | undefined {
    let low = 0;
    let high = this.runs.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (matches(this.runs[middle])) low = middle + 1;
      else high = middle;
    }
    return this.runs[low - 1];
  }
}

/** How much happened in each of `count` equal slices of the timeline, from 0 to 1. */
export function activityLevels(timeline: Timeline, times: number[], count: number): number[] {
  const levels = new Array<number>(count).fill(0);
  if (timeline.duration === 0) return levels;
  for (const t of times) {
    const slice = Math.floor((timeline.toPosition(t) / timeline.duration) * count);
    levels[Math.min(count - 1, slice)]++;
  }
  const busiest = Math.max(...levels);
  // The square root keeps quiet stretches visible next to a burst of typing.
  return levels.map((level) => Math.sqrt(level / busiest));
}

/** 65000 -> "1:05", 3665000 -> "1:01:05" */
export function formatPosition(ms: number): string {
  const total = Math.floor(ms / 1000);
  const [hours, minutes, seconds] = [
    Math.floor(total / 3600),
    Math.floor(total / 60) % 60,
    total % 60,
  ];
  const tail = `${String(seconds).padStart(2, '0')}`;
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${tail}` : `${minutes}:${tail}`;
}
