import type { Marker } from '@coderscreen/recording';
import { Tooltip } from '@coderscreen/ui/tooltip';
import { type PointerEvent, useMemo, useRef } from 'react';
import type { Player, PlayerState } from '@/lib/recording/player';
import { activityLevels, formatPosition } from '@/lib/recording/timeline';
import { cx } from '@/lib/utils';
import { momentColor } from './momentStyle';

const BARS = 160;
// Shorter pauses aren't worth pointing out.
const LONG_PAUSE_MS = 60 * 1000;

interface PlaybackTimelineProps {
  player: Player;
  state: PlayerState;
  times: number[];
  moments: Marker[];
  onJump: (moment: Marker) => void;
}

/** The scrubber: how busy the session was, the moments in it, and where we are. */
export const PlaybackTimeline = ({
  player,
  state,
  times,
  moments,
  onJump,
}: PlaybackTimelineProps) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const { timeline, position } = state;
  const levels = useMemo(() => activityLevels(timeline, times, BARS), [timeline, times]);
  const percent = (at: number) => `${timeline.duration ? (at / timeline.duration) * 100 : 0}%`;

  const seekTo = (event: PointerEvent) => {
    const track = trackRef.current?.getBoundingClientRect();
    if (track)
      player.seekPosition(((event.clientX - track.left) / track.width) * timeline.duration);
  };

  return (
    <div className='relative'>
      <div className='relative h-4'>
        {moments.map((moment, i) => (
          <Tooltip
            // biome-ignore lint/suspicious/noArrayIndexKey: moments never change order
            key={i}
            triggerAsChild
            content={
              <span data-ph-mask>
                {formatPosition(timeline.toPosition(moment.t))} {moment.label}
              </span>
            }
          >
            <button
              type='button'
              aria-label={moment.label}
              onClick={() => onJump(moment)}
              style={{ left: percent(timeline.toPosition(moment.t)) }}
              className={cx(
                'absolute top-0.5 size-2.5 -translate-x-1/2 cursor-pointer rounded-full ring-2 ring-white hover:scale-125',
                momentColor(moment.type)
              )}
            />
          </Tooltip>
        ))}
      </div>

      <div
        ref={trackRef}
        role='slider'
        tabIndex={0}
        aria-label='Position in the recording'
        aria-valuemin={0}
        aria-valuemax={Math.round(timeline.duration / 1000)}
        aria-valuenow={Math.round(position / 1000)}
        aria-valuetext={formatPosition(position)}
        className='relative h-10 cursor-pointer touch-none overflow-hidden rounded-md bg-gray-100'
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          seekTo(event);
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) seekTo(event);
        }}
      >
        <div className='flex h-full items-end gap-px px-px'>
          {levels.map((level, i) => (
            <div
              // biome-ignore lint/suspicious/noArrayIndexKey: a fixed number of slices
              key={i}
              style={{ height: `${level * 100}%` }}
              className={cx(
                'min-w-0 flex-1 rounded-t-sm',
                (i + 0.5) / BARS <= position / timeline.duration ? 'bg-primary' : 'bg-gray-300'
              )}
            />
          ))}
        </div>
        {timeline.pauses
          .filter((pause) => pause.ms >= LONG_PAUSE_MS)
          .map((pause) => (
            <div
              key={pause.position}
              title={`${formatPosition(pause.ms)} without activity`}
              style={{ left: percent(pause.position) }}
              className='absolute inset-y-0 border-l border-dashed border-gray-400'
            />
          ))}
        <div
          style={{ left: percent(position) }}
          className='pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-gray-900'
        />
      </div>
    </div>
  );
};
