import { ComparisonTable } from '@/components/common/ComparisonTable';
import { FaqSection } from '@/components/common/FaqSection';
import { MarketingCTA } from '@/components/common/MarketingCTA';
import { PageHero } from '@/components/common/PageHero';
import { LandingPlatform } from '@/components/landing/LandingPlatform';
import { Frame, SectionHeader, sentence, TileGrid } from '@/components/landing/primitives';
import type { CompetitorData, FeatureComparison } from '@/lib/alternativeConfig';
import { AlternativeLinks } from './AlternativeLinks';
import { AlternativePricing } from './AlternativePricing';

// Open Source first, then core features, then the rest in their original order.
const sortFeatures = (features: FeatureComparison[]) =>
  [...features].sort((a, b) => {
    if (a.name === 'Open Source') return -1;
    if (b.name === 'Open Source') return 1;
    if (a.isCoreFeature && !b.isCoreFeature) return -1;
    if (!a.isCoreFeature && b.isCoreFeature) return 1;
    return 0;
  });

export const AlternativePageView = ({ competitor }: { competitor: CompetitorData }) => {
  const name = competitor.displayName;

  return (
    <div className='min-h-screen bg-white'>
      <PageHero
        eyebrow={`${name} alternative`}
        title={competitor.hero.title}
        trail={competitor.hero.subtitle}
        description={competitor.hero.description}
        secondary={{ href: '#compare', label: `Compare with ${name}` }}
      />

      <Frame>
        <SectionHeader eyebrow='Why switch' lead={sentence(competitor.whySwitch.title)} />
        <TileGrid items={competitor.whySwitch.reasons} />
        <div className='h-16' />
      </Frame>

      <LandingPlatform />

      <Frame id='compare'>
        <SectionHeader
          eyebrow='Features'
          lead={`CoderScreen vs ${name}.`}
          trail='Feature by feature.'
        />
        <ComparisonTable
          columns={[{ name: 'CoderScreen', highlight: true }, { name }]}
          rows={sortFeatures(competitor.comparison.features).map((feature) => ({
            name: feature.name,
            values: [feature.coderScreenHas, feature.competitorHas],
          }))}
        />
      </Frame>

      <AlternativePricing competitor={competitor} />
      <FaqSection items={competitor.faq} />
      <AlternativeLinks exclude={competitor.slug} />
      <MarketingCTA />
    </div>
  );
};
