import { FaqSection } from '@/components/common/FaqSection';
import { MarketingCTA } from '@/components/common/MarketingCTA';
import { PageHero } from '@/components/common/PageHero';
import { Frame, SectionHeader, TileGrid } from '@/components/landing/primitives';
import type { RoundupPage } from '@/lib/roundupConfig';
import { AlternativeLinks } from '../AlternativeLinks';
import { FeaturesToLookFor } from './FeaturesToLookFor';
import { LeaderboardCard } from './LeaderboardCard';
import { RoundupList } from './RoundupList';
import { RoundupProse } from './RoundupProse';
import { RoundupTable } from './RoundupTable';
import { RoundupWhyUs } from './RoundupWhyUs';

export const RoundupPageView = ({ roundup }: { roundup: RoundupPage }) => {
  return (
    <div className='min-h-screen bg-white'>
      <PageHero
        eyebrow={`${roundup.competitorName} alternatives`}
        title={roundup.hero.title}
        description={roundup.hero.intro}
        primaryLabel='Try CoderScreen free'
        secondary={{ href: '#reviews', label: 'Read the reviews' }}
        aside={<LeaderboardCard roundup={roundup} />}
      />
      <RoundupProse
        eyebrow='The basics'
        title={roundup.whatIs.title}
        paragraphs={roundup.whatIs.paragraphs}
      />
      <RoundupTable roundup={roundup} />
      <RoundupList roundup={roundup} />
      <FeaturesToLookFor roundup={roundup} />

      <Frame>
        <SectionHeader
          eyebrow='Buying guide'
          lead={`How to choose a ${roundup.competitorName} alternative.`}
          trail='It depends on how you hire.'
        />
        <TileGrid
          columns={2}
          items={roundup.buyingGuide.map((segment) => ({
            title: segment.segment,
            description: segment.advice,
          }))}
        />
        <div className='h-16' />
      </Frame>

      <Frame>
        <SectionHeader eyebrow='Benefits' lead={roundup.benefits.title} />
        <TileGrid columns={4} items={roundup.benefits.items} />
        <div className='h-16' />
      </Frame>

      <RoundupWhyUs roundup={roundup} />
      <RoundupProse
        eyebrow='Methodology'
        title={roundup.methodology.title}
        paragraphs={roundup.methodology.paragraphs}
        muted
      />
      <FaqSection items={roundup.faq} />
      <AlternativeLinks exclude={roundup.slug} />
      <MarketingCTA />
    </div>
  );
};
