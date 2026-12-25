import type { Marker } from '@coderscreen/recording';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { capture } from '@/lib/posthog';
import { Player } from '@/lib/recording/player';

// Smooth enough for typing, and half the work of every frame.
const FRAME_MS = 1000 / 30;
const SKIP_MS = 5000;

/** The next moment after the playhead, or the one before it. */
export function neighborMoment(moments: Marker[], t: number, direction: 1 | -1) {
  return direction === 1
    ? moments.find((moment) => moment.t > t)
    : // A little slack, or it would keep landing on the moment just jumped to.
      moments.findLast((moment) => moment.t < t - 1000);
}

/** Runs the clock of a recording, with keyboard shortcuts. */
export function usePlayer(times: number[], moments: Marker[]) {
  const player = useMemo(() => new Player(times), [times]);
  const state = useSyncExternalStore(player.subscribe, player.getState);

  useEffect(() => {
    if (!state.playing) return;
    let last = 0;
    let frame = requestAnimationFrame(function run(now) {
      if (now - last >= FRAME_MS) {
        last = now;
        player.tick(now);
      }
      frame = requestAnimationFrame(run);
    });
    return () => cancelAnimationFrame(frame);
  }, [player, state.playing]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.closest('input, textarea, [role="combobox"], [role="listbox"], [role="tablist"]'))
        return;
      const jump = (direction: 1 | -1) => {
        const moment = neighborMoment(moments, player.getState().t, direction);
        if (moment) player.seek(moment.t);
        capture('recording_moment_jumped', { from: 'keyboard' });
      };
      switch (event.key) {
        case ' ':
          player.toggle();
          break;
        case 'ArrowLeft':
          player.skip(-SKIP_MS);
          break;
        case 'ArrowRight':
          player.skip(SKIP_MS);
          break;
        case 'n':
          jump(1);
          break;
        case 'p':
          jump(-1);
          break;
        default:
          return;
      }
      event.preventDefault();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [player, moments]);

  return { player, state };
}
