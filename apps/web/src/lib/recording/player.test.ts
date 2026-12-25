import { describe, expect, it } from 'vitest';
import { Player } from './player';
import { activityLevels, formatPosition, Timeline } from './timeline';

const SECOND = 1000;
const HOUR = 60 * 60 * SECOND;
const start = Date.UTC(2026, 11, 25, 9);
// Ten seconds of typing, two hours of nothing, ten more seconds.
const times = [0, 5, 10, 7210, 7215, 7220].map((s) => start + s * SECOND);

describe('Timeline', () => {
  const timeline = new Timeline(times, 20 * SECOND);

  it('cuts long pauses down to a second', () => {
    expect(timeline.duration).toBe(21 * SECOND);
    expect(timeline.pauses).toEqual([{ position: 11 * SECOND, ms: 2 * HOUR }]);
  });

  it('maps every moment there and back', () => {
    for (const t of times) expect(timeline.toTime(timeline.toPosition(t))).toBe(t);
    // Inside the pause, and outside the recording.
    expect(timeline.toPosition(start + HOUR)).toBe(11 * SECOND);
    expect(timeline.toPosition(start - HOUR)).toBe(0);
    expect(timeline.toPosition(start + 9 * HOUR)).toBe(timeline.duration);
  });

  it('copes with a recording of nothing, or of one moment', () => {
    expect(new Timeline([], 1).duration).toBe(0);
    expect(new Timeline([], 1).toTime(5)).toBe(0);
    expect(new Timeline([start], 1).toTime(5)).toBe(start);
    expect(activityLevels(new Timeline([start], 1), [start], 3)).toEqual([0, 0, 0]);
  });

  it('shows where the activity was', () => {
    const levels = activityLevels(timeline, times, 21);
    expect(levels).toHaveLength(21);
    expect(levels.filter((level) => level > 0)).toHaveLength(times.length);
  });

  it('formats positions', () => {
    expect([0, 65_000, 3_665_000].map(formatPosition)).toEqual(['0:00', '1:05', '1:01:05']);
  });
});

describe('Player', () => {
  it('plays at the chosen speed and stops at the end', () => {
    const player = new Player(times);
    player.setSpeed(4);
    player.play();
    player.tick(100);
    player.tick(1100);
    expect(player.getState()).toMatchObject({ position: 4 * SECOND, t: start + 4 * SECOND });
    player.tick(60_000);
    expect(player.getState()).toMatchObject({ playing: false, t: times[times.length - 1] });
    player.play();
    expect(player.getState()).toMatchObject({ playing: true, position: 0 });
  });

  it("doesn't jump ahead by the time spent paused", () => {
    const player = new Player(times);
    player.play();
    player.tick(0);
    player.tick(1000);
    player.pause();
    player.play();
    player.tick(50_000);
    expect(player.getState().position).toBe(1000);
  });

  it('stays at the same moment when pauses are shown or skipped', () => {
    const player = new Player(times);
    player.seek(times[4]);
    const skipped = player.getState().timeline.duration;
    player.setSkipIdle(false);
    expect(player.getState().t).toBe(times[4]);
    // Two hours are still too long to sit through.
    expect(player.getState().timeline.duration).toBe(skipped);
  });
});
