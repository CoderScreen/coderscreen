import type { Marker } from '@coderscreen/recording';
import { useEffect, useRef } from 'react';
import type { Timeline } from '@/lib/recording/timeline';
import { formatPosition } from '@/lib/recording/timeline';
import { cx } from '@/lib/utils';
import { momentColor } from './momentStyle';

interface MomentListProps {
  moments: Marker[];
  timeline: Timeline;
  t: number;
  onJump: (moment: Marker) => void;
}

/** Everything notable that happened, to jump straight to it. */
export const MomentList = ({ moments, timeline, t, onJump }: MomentListProps) => {
  const currentRef = useRef<HTMLLIElement>(null);
  const current = moments.findLastIndex((moment) => moment.t <= t);

  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll when the current moment changes
  useEffect(() => {
    currentRef.current?.scrollIntoView({ block: 'nearest' });
  }, [current]);

  if (moments.length === 0) {
    return (
      <p className='p-4 text-sm text-gray-500'>
        Code runs and questions to the AI show up here. There weren't any.
      </p>
    );
  }

  return (
    <ul className='p-2' data-ph-mask>
      {moments.map((moment, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: moments never change order
        <li key={i} ref={i === current ? currentRef : undefined}>
          <button
            type='button'
            onClick={() => onJump(moment)}
            className={cx(
              'flex w-full cursor-pointer items-baseline gap-3 rounded-md px-2 py-1.5 text-left text-sm hover:bg-gray-100',
              i === current ? 'bg-gray-100 text-gray-900' : 'text-gray-600'
            )}
          >
            <span className='w-12 shrink-0 text-right tabular-nums text-gray-500'>
              {formatPosition(timeline.toPosition(moment.t))}
            </span>
            <span className={cx('size-2 shrink-0 rounded-full', momentColor(moment.type))} />
            <span className='min-w-0 break-words'>{moment.label}</span>
          </button>
        </li>
      ))}
    </ul>
  );
};
