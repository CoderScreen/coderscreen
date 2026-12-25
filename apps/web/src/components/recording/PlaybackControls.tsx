import type { Marker } from '@coderscreen/recording';
import { Button } from '@coderscreen/ui/button';
import { Label } from '@coderscreen/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@coderscreen/ui/select';
import { Switch } from '@coderscreen/ui/switch';
import { Tooltip } from '@coderscreen/ui/tooltip';
import {
  RiPauseFill,
  RiPlayFill,
  RiRestartLine,
  RiSkipBackLine,
  RiSkipForwardLine,
} from '@remixicon/react';
import { formatDatetime } from '@/lib/dateUtils';
import { capture } from '@/lib/posthog';
import { type Player, type PlayerState, SPEEDS, type Speed } from '@/lib/recording/player';
import { formatPosition } from '@/lib/recording/timeline';
import { PlaybackTimeline } from './PlaybackTimeline';
import { neighborMoment } from './usePlayer';

interface PlaybackControlsProps {
  player: Player;
  state: PlayerState;
  times: number[];
  moments: Marker[];
}

export const PlaybackControls = ({ player, state, times, moments }: PlaybackControlsProps) => {
  const { playing, position, timeline, t, speed, skipIdle } = state;
  const ended = position >= timeline.duration;
  const previous = neighborMoment(moments, t, -1);
  const next = neighborMoment(moments, t, 1);

  const jump = (moment: Marker | undefined, from: string) => {
    if (!moment) return;
    player.seek(moment.t);
    capture('recording_moment_jumped', { from, type: moment.type });
  };
  const playLabel = playing ? 'Pause' : ended ? 'Play again' : 'Play';

  return (
    <div className='space-y-3 border-t bg-white px-4 py-3'>
      <PlaybackTimeline
        player={player}
        state={state}
        times={times}
        moments={moments}
        onJump={(moment) => jump(moment, 'timeline')}
      />

      <div className='flex flex-wrap items-center justify-between gap-x-6 gap-y-2'>
        <div className='flex items-center gap-2'>
          <Tooltip triggerAsChild content='Previous moment (P)'>
            <Button
              variant='icon'
              icon={RiSkipBackLine}
              aria-label='Previous moment'
              disabled={!previous}
              onClick={() => jump(previous, 'button')}
            />
          </Tooltip>
          <Tooltip triggerAsChild content={`${playLabel} (space)`}>
            <Button
              icon={playing ? RiPauseFill : ended ? RiRestartLine : RiPlayFill}
              aria-label={playLabel}
              onClick={() => {
                player.toggle();
                if (!playing) capture('recording_played', { speed, skipIdle });
              }}
            />
          </Tooltip>
          <Tooltip triggerAsChild content='Next moment (N)'>
            <Button
              variant='icon'
              icon={RiSkipForwardLine}
              aria-label='Next moment'
              disabled={!next}
              onClick={() => jump(next, 'button')}
            />
          </Tooltip>
          <span className='ml-2 text-sm tabular-nums text-gray-900'>
            {formatPosition(position)}
            <span className='text-gray-500'> / {formatPosition(timeline.duration)}</span>
          </span>
          <span className='ml-2 hidden text-sm text-gray-500 md:inline'>{formatDatetime(t)}</span>
        </div>

        <div className='flex items-center gap-4'>
          <div className='flex items-center gap-2'>
            <Switch
              id='skip-idle'
              checked={skipIdle}
              onCheckedChange={(checked) => player.setSkipIdle(checked)}
            />
            <Label htmlFor='skip-idle'>Skip pauses</Label>
          </div>
          <Select
            value={String(speed)}
            onValueChange={(value) => {
              player.setSpeed(Number(value) as Speed);
              capture('recording_speed_changed', { speed: Number(value) });
            }}
          >
            <SelectTrigger aria-label='Speed' className='w-20'>
              <SelectValue />
            </SelectTrigger>
            {/* Or the space bar would open this again instead of playing. */}
            <SelectContent onCloseAutoFocus={(event) => event.preventDefault()}>
              {SPEEDS.map((option) => (
                <SelectItem key={option} value={String(option)}>
                  {option}x
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    </div>
  );
};
