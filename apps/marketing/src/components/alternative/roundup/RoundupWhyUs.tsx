import { Frame, PillLink, SectionHeader, Surface } from '@/components/landing/primitives';
import type { RoundupPage } from '@/lib/roundupConfig';
import { siteConfig } from '@/lib/siteConfig';

export const RoundupWhyUs = ({ roundup }: { roundup: RoundupPage }) => {
  const { caseStudy } = roundup.whyUs;

  return (
    <Frame>
      <SectionHeader eyebrow='Why CoderScreen' lead={roundup.whyUs.title} />
      <div className='grid gap-10 px-6 pb-20 md:px-10 lg:grid-cols-[1.2fr_1fr] lg:gap-16'>
        <div>
          <div className='space-y-4'>
            {roundup.whyUs.paragraphs.map((paragraph) => (
              <p key={paragraph.slice(0, 32)} className='text-pretty leading-relaxed text-gray-500'>
                {paragraph}
              </p>
            ))}
          </div>
          <div className='mt-8'>
            <PillLink href={siteConfig.external.getStarted} variant='accent' arrow>
              Get started with CoderScreen
            </PillLink>
          </div>
        </div>
        {caseStudy && (
          <Surface className='self-start p-6 md:p-8'>
            <figure>
              {caseStudy.metric && (
                <p className='text-4xl font-medium tracking-[-0.03em] text-gray-950'>
                  {caseStudy.metric}
                </p>
              )}
              <blockquote className='mt-4 text-pretty leading-relaxed text-gray-700'>
                “{caseStudy.quote}”
              </blockquote>
              <figcaption className='mt-4 text-sm text-gray-500'>
                {caseStudy.author}, {caseStudy.customer}
              </figcaption>
            </figure>
          </Surface>
        )}
      </div>
    </Frame>
  );
};
