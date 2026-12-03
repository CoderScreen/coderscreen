import { CARD_SHADOW } from '@/components/landing/primitives';
import type { RoundupPage } from '@/lib/roundupConfig';
import { toolsDatabase } from '@/lib/toolsDatabase';
import { cx } from '@/lib/utils';
import { OurPick } from './OurPick';
import { ToolLogo } from './ToolLogo';

export const LeaderboardCard = ({ roundup }: { roundup: RoundupPage }) => {
  const tools = roundup.toolSlugs.map((slug) => toolsDatabase[slug]).filter(Boolean);

  return (
    <div className={cx('overflow-hidden rounded-2xl bg-white', CARD_SHADOW)}>
      <div className='flex items-center justify-between border-b border-gray-100 px-5 py-3'>
        <span className='text-xs font-medium uppercase tracking-[0.06em] text-gray-500'>
          Our 2026 ranking
        </span>
        <span className='text-xs text-gray-400'>{tools.length} compared</span>
      </div>
      <ul>
        {tools.map((tool, index) => (
          <li
            key={tool.slug}
            className={cx(
              'flex items-center gap-3 border-b border-gray-100 px-5 py-3 last:border-0',
              tool.isUs && 'bg-[#f6f7f9]'
            )}
          >
            <span className='w-4 text-sm tabular-nums text-gray-400'>{index + 1}</span>
            <ToolLogo tool={tool} className='size-8' />
            <span className='flex min-w-0 flex-1 items-center gap-2'>
              <span className='truncate text-sm font-medium text-gray-950'>{tool.name}</span>
              {tool.isUs && <OurPick />}
            </span>
            <span className='shrink-0 text-sm tabular-nums text-gray-950'>
              {tool.rating ? (
                <>
                  {tool.rating.score.toFixed(1)}
                  <span className='text-gray-400'> / 5</span>
                </>
              ) : (
                <span className='text-gray-400'>{tool.isUs ? 'New' : '-'}</span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
};
