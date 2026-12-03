import { Frame, SectionHeader } from '@/components/landing/primitives';
import type { RoundupPage } from '@/lib/roundupConfig';
import { cx } from '@/lib/utils';
import { TD, TH } from './tableStyles';

export const FeaturesToLookFor = ({ roundup }: { roundup: RoundupPage }) => (
  <Frame>
    <SectionHeader
      eyebrow='What to look for'
      lead='Features worth comparing.'
      trail='And why each one matters.'
    />
    <div className='overflow-x-auto px-6 pb-20 md:px-10'>
      <table className='w-full min-w-[640px] border-collapse'>
        <thead>
          <tr className='border-b border-gray-200'>
            <th className={TH}>Feature</th>
            <th className={TH}>What it does</th>
            <th className={TH}>Why it matters</th>
          </tr>
        </thead>
        <tbody>
          {roundup.featuresToLookFor.map((row) => (
            <tr key={row.feature} className='border-b border-gray-100 last:border-0'>
              <td className={cx(TD, 'whitespace-nowrap align-top font-medium')}>{row.feature}</td>
              <td className={cx(TD, 'align-top')}>{row.whatItDoes}</td>
              <td className={cx(TD, 'align-top text-gray-500')}>{row.whyItMatters}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </Frame>
);
