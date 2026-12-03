import { ComparisonTable } from '@/components/common/ComparisonTable';
import { FaqSection } from '@/components/common/FaqSection';
import { LinkGrid } from '@/components/common/LinkGrid';
import { MarketingCTA } from '@/components/common/MarketingCTA';
import { PageHero } from '@/components/common/PageHero';
import { Frame, PillLink, SectionHeader, Surface } from '@/components/landing/primitives';
import { type ComparisonData, comparisonData } from '@/lib/comparisonConfig';
import { siteConfig } from '@/lib/siteConfig';
import { cx } from '@/lib/utils';

export const ComparePageView = ({ comparison }: { comparison: ComparisonData }) => {
  const { toolA, toolB, verdict, pricing } = comparison;
  const a = toolA.displayName;
  const b = toolB.displayName;

  const verdicts = [
    { name: a, text: verdict.toolABestFor, label: 'Best for' },
    { name: b, text: verdict.toolBBestFor, label: 'Best for' },
    { name: 'CoderScreen', text: verdict.coderScreenAdvantage, label: 'Why consider it', us: true },
  ];

  const prices = [
    { name: a, price: pricing.toolAPrice, notes: pricing.toolANotes },
    { name: b, price: pricing.toolBPrice, notes: pricing.toolBNotes },
    {
      name: 'CoderScreen',
      price: pricing.coderScreenPrice,
      notes: pricing.coderScreenNotes,
      us: true,
    },
  ];

  const others = Object.values(comparisonData)
    .filter((c) => c.slug !== comparison.slug)
    .map((c) => ({
      href: `/compare/${c.slug}`,
      label: `${c.toolA.displayName} vs ${c.toolB.displayName}`,
    }));

  return (
    <div className='min-h-screen bg-white'>
      <PageHero
        eyebrow='Comparison'
        title={
          <>
            {a} <span className='text-gray-400'>vs</span> {b}.
          </>
        }
        description={comparison.hero.description}
        primaryLabel='Try CoderScreen free'
        secondary={{ href: '#features', label: 'Compare features' }}
      />

      <Frame>
        <SectionHeader
          eyebrow='Quick summary'
          lead='The short version.'
          description={verdict.summary}
        />
        <div className='grid grid-cols-1 gap-3 px-6 pb-20 md:grid-cols-3 md:px-10'>
          {verdicts.map((item) =>
            item.us ? (
              <Surface key={item.name} className='p-6'>
                <p className='text-xs font-medium uppercase tracking-[0.06em] text-primary'>
                  {item.label}
                </p>
                <h3 className='mt-3 text-lg font-medium tracking-tight text-gray-950'>
                  {item.name}
                </h3>
                <p className='mt-2 text-sm leading-relaxed text-gray-600'>{item.text}</p>
              </Surface>
            ) : (
              <div key={item.name} className='rounded-2xl p-6 ring-1 ring-inset ring-gray-200'>
                <p className='text-xs font-medium uppercase tracking-[0.06em] text-gray-500'>
                  {item.label}
                </p>
                <h3 className='mt-3 text-lg font-medium tracking-tight text-gray-950'>
                  {item.name}
                </h3>
                <p className='mt-2 text-sm leading-relaxed text-gray-500'>{item.text}</p>
              </div>
            )
          )}
        </div>
      </Frame>

      <Frame id='features'>
        <SectionHeader
          eyebrow='Features'
          lead='Feature by feature.'
          trail={`${a}, ${b} and CoderScreen.`}
        />
        <ComparisonTable
          columns={[{ name: a }, { name: b }, { name: 'CoderScreen', highlight: true }]}
          rows={comparison.comparison.features.map((feature) => ({
            name: feature.name,
            values: [feature.toolA, feature.toolB, feature.coderScreen],
          }))}
        />
      </Frame>

      <Frame>
        <SectionHeader
          eyebrow='Pricing'
          lead='What each one costs.'
          trail='Starting prices side by side.'
        />
        <ul className='grid grid-cols-1 gap-px border-y border-gray-200 bg-gray-200 md:grid-cols-3'>
          {prices.map((item) => (
            <li
              key={item.name}
              className={cx('px-6 py-8 md:px-8', item.us ? 'bg-[#f6f7f9]' : 'bg-white')}
            >
              <p className='text-sm text-gray-500'>{item.name}</p>
              <p className='mt-3 text-3xl font-medium tracking-[-0.03em] text-gray-950'>
                {item.price}
              </p>
              {item.notes && <p className='mt-2 text-sm text-gray-500'>{item.notes}</p>}
            </li>
          ))}
        </ul>
        <div className='px-6 py-10 md:px-10'>
          <PillLink href={siteConfig.external.getStarted} variant='accent' arrow>
            Get started free
          </PillLink>
        </div>
      </Frame>

      <FaqSection items={comparison.faq} />
      <LinkGrid
        eyebrow='More comparisons'
        groups={[{ title: 'Other head-to-heads.', links: others }]}
      />
      <MarketingCTA />
    </div>
  );
};
