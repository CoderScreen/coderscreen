import { RiCheckLine } from '@remixicon/react';
import type { ReactNode } from 'react';
import { type FaqItem, FaqSection } from '@/components/common/FaqSection';
import { MarketingCTA } from '@/components/common/MarketingCTA';
import { PageHero } from '@/components/common/PageHero';
import { LandingPricing } from '@/components/landing/LandingPricing';
import { Frame, SectionHeader, Surface, sentence, TileGrid } from '@/components/landing/primitives';
import { cx } from '@/lib/utils';

export interface FeatureSection {
  title: string;
  description: string;
  bullets?: string[];
  visual: ReactNode;
}

export interface FeatureContent {
  hero: {
    eyebrow: string;
    title: string;
    subtitle: string;
    description: string;
  };
  valueProps: {
    title: string;
    items: Array<{ title: string; description: string }>;
  };
  features: {
    title: string;
    items: FeatureSection[];
  };
  faq: FaqItem[];
}

export const FeaturePageView = ({ content }: { content: FeatureContent }) => {
  return (
    <div className='min-h-screen bg-white'>
      <PageHero
        eyebrow={content.hero.eyebrow}
        title={content.hero.title}
        trail={content.hero.subtitle}
        description={content.hero.description}
        secondary={{ href: '#features', label: 'See how it works' }}
      />

      <Frame>
        <SectionHeader eyebrow='Why CoderScreen' lead={sentence(content.valueProps.title)} />
        <TileGrid items={content.valueProps.items} />
        <div className='h-16' />
      </Frame>

      <Frame id='features'>
        <SectionHeader eyebrow='Features' lead={sentence(content.features.title)} />
        <div className='space-y-20 px-6 pb-24 md:px-10'>
          {content.features.items.map((feature, index) => (
            <article
              key={feature.title}
              className='grid grid-cols-1 items-center gap-8 lg:grid-cols-[1fr_1.35fr] lg:gap-14'
            >
              <div className={cx(index % 2 === 1 && 'lg:order-2')}>
                <h3 className='text-balance text-2xl font-medium leading-tight tracking-[-0.025em] text-gray-950 md:text-[28px]'>
                  {feature.title}
                </h3>
                <p className='mt-4 text-pretty leading-relaxed text-gray-500'>
                  {feature.description}
                </p>
                {feature.bullets && (
                  <ul className='mt-6 space-y-2.5'>
                    {feature.bullets.map((bullet) => (
                      <li key={bullet} className='flex gap-2.5 text-sm text-gray-700'>
                        <RiCheckLine
                          className='mt-0.5 size-4 shrink-0 text-gray-400'
                          aria-hidden='true'
                        />
                        {bullet}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <Surface
                className={cx(
                  'flex items-center justify-center p-4 md:p-8',
                  index % 2 === 1 && 'lg:order-1'
                )}
              >
                {feature.visual}
              </Surface>
            </article>
          ))}
        </div>
      </Frame>

      <LandingPricing framed />
      <FaqSection items={content.faq} />
      <MarketingCTA />
    </div>
  );
};
