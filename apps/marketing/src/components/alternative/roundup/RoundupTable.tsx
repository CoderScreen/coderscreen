import { Frame, SectionHeader } from '@/components/landing/primitives';
import type { RoundupPage } from '@/lib/roundupConfig';
import { toolsDatabase } from '@/lib/toolsDatabase';
import { cx } from '@/lib/utils';
import { OurPick } from './OurPick';
import { ToolLogo } from './ToolLogo';
import { TD, TH } from './tableStyles';

export const RoundupTable = ({ roundup }: { roundup: RoundupPage }) => {
  const tools = roundup.toolSlugs.map((slug) => toolsDatabase[slug]).filter(Boolean);

  return (
    <Frame>
      <SectionHeader
        eyebrow='At a glance'
        lead={`The best ${roundup.competitorName} alternatives.`}
        trail='Before the detailed reviews.'
      />
      <div className='overflow-x-auto px-6 pb-20 md:px-10'>
        <table className='w-full min-w-[720px] border-collapse'>
          <thead>
            <tr className='border-b border-gray-200'>
              <th className={TH}>Tool</th>
              <th className={TH}>Best for</th>
              <th className={TH}>Rating</th>
              <th className={TH}>Starting price</th>
              <th className={TH}>Free option</th>
            </tr>
          </thead>
          <tbody>
            {tools.map((tool) => (
              <tr
                key={tool.slug}
                className={cx(
                  'border-b border-gray-100 last:border-0',
                  tool.isUs && 'bg-[#f6f7f9]'
                )}
              >
                <td className={TD}>
                  <div className='flex items-center gap-3'>
                    <ToolLogo tool={tool} className='size-9' />
                    <span className='font-medium'>{tool.name}</span>
                    {tool.isUs && <OurPick />}
                  </div>
                </td>
                <td className={cx(TD, 'max-w-xs text-gray-500')}>{tool.bestForTag}</td>
                <td className={cx(TD, 'whitespace-nowrap tabular-nums')}>
                  {tool.rating ? (
                    <>
                      {tool.rating.score.toFixed(1)}
                      <span className='text-gray-400'> / 5</span>
                    </>
                  ) : (
                    <span className='text-gray-400'>{tool.isUs ? 'New' : '-'}</span>
                  )}
                </td>
                <td className={cx(TD, 'whitespace-nowrap')}>{tool.startingPrice}</td>
                <td className={cx(TD, 'text-gray-500')}>{tool.freeOption}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Frame>
  );
};
