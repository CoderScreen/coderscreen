'use client';

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@coderscreen/ui/accordion';
import { Eyebrow, Frame, PillLink, Surface, TwoToneHeading } from '@/components/landing/primitives';
import { siteConfig } from '@/lib/siteConfig';

export interface FaqItem {
  question: string;
  answer: string;
}

export const FaqSection = ({
  items,
  lead = 'Questions, answered.',
  trail = 'Before you send the first link.',
  id = 'faq',
}: {
  items: FaqItem[];
  lead?: string;
  trail?: string;
  id?: string;
}) => {
  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: { '@type': 'Answer', text: item.answer },
    })),
  };

  return (
    <Frame id={id}>
      <script
        type='application/ld+json'
        // biome-ignore lint/security/noDangerouslySetInnerHtml: needed for SEO schema
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />
      <div className='px-6 pb-12 pt-20 md:px-10 md:pt-24'>
        <Eyebrow className='mb-5'>FAQ</Eyebrow>
        <TwoToneHeading lead={lead} trail={trail} />
      </div>

      <div className='grid grid-cols-1 gap-10 px-6 pb-20 md:px-10 lg:grid-cols-[280px_1fr] lg:gap-16'>
        <aside className='order-last lg:order-first'>
          <Surface className='p-6 lg:sticky lg:top-28'>
            <h3 className='font-medium tracking-tight text-gray-950'>
              Something else on your mind?
            </h3>
            <p className='mt-2 text-sm leading-relaxed text-gray-500'>
              Email the team directly. You&apos;ll hear back from a person, usually the same day.
            </p>
            <div className='mt-5 flex flex-wrap gap-2'>
              <PillLink href={siteConfig.external.contactSupport} variant='dark'>
                Email us
              </PillLink>
              <PillLink href={siteConfig.external.githubRepo} variant='outline' external>
                Open an issue
              </PillLink>
            </div>
          </Surface>
        </aside>

        <Accordion type='single' collapsible className='w-full border-t border-gray-200'>
          {items.map((item, index) => (
            <AccordionItem
              key={item.question}
              value={`item-${index}`}
              className='border-b border-gray-200'
            >
              <AccordionTrigger className='gap-4 py-5 text-left text-base font-medium tracking-tight text-gray-950 hover:no-underline'>
                {item.question}
              </AccordionTrigger>
              <AccordionContent className='pb-5 pr-8 text-[15px] leading-relaxed text-gray-500'>
                {item.answer}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </Frame>
  );
};
