'use client';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@coderscreen/ui/accordion';
import { siteConfig } from '@/lib/siteConfig';
import { Eyebrow, Frame, PillLink, Surface, TwoToneHeading } from './primitives';

const FAQ_ITEMS = [
  {
    question: 'Do you offer a free plan?',
    answer:
      'Yes. Our Basic tier includes the core features and allows up to three interviews per month. No credit card is required and you can upgrade to the Starter or Scale plan at any time.',
  },
  {
    question: 'Can I upgrade, downgrade, or cancel anytime?',
    answer:
      'Yes. You can upgrade to access more features or usage, downgrade if your needs change, or cancel anytime. Any unused time is prorated and credited where applicable.',
  },
  {
    question: 'What languages and frameworks are supported?',
    answer:
      'We support TypeScript, Python, JavaScript, Go, Rust, Java, C, C++, PHP, Ruby, Bash, and are constantly adding more. Our platform supports multi-file projects, whiteboard sessions, and automated grading via test cases.',
  },
  {
    question: 'Can I organize and reuse interview questions?',
    answer:
      'Yes. The Question Library lets you tag, categorize, and template prompts with markdown, visuals, and starter code to reuse across interviews.',
  },
  {
    question: 'Can I look back at an interview after it ends?',
    answer:
      'Yes. Ended interviews stay open in read-only mode, so the final code, whiteboard and output are where you left them. Your notes stay editable, and the summary page keeps the interview details and your final notes.',
  },
  {
    question: 'Can I connect CoderScreen to our own tools?',
    answer:
      'Paid plans include API access, so you can pull interview and assessment data into your own workflows. Built-in ATS integrations for Greenhouse, Lever and Ashby are next on our roadmap.',
  },
  {
    question: 'Are there discounts for startups, nonprofits, or education?',
    answer:
      'Yes. We offer discounted plans for startup teams, educational institutions, and nonprofits. Please contact us to confirm eligibility and pricing.',
  },
];

const faqSchema = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: FAQ_ITEMS.map((item) => ({
    '@type': 'Question',
    name: item.question,
    acceptedAnswer: {
      '@type': 'Answer',
      text: item.answer,
    },
  })),
};

export const LandingFAQ = () => {
  return (
    <Frame id='faq'>
      <script
        type='application/ld+json'
        // biome-ignore lint/security/noDangerouslySetInnerHtml: needed for SEO schema
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />
      <div className='px-6 pb-12 pt-20 md:px-10 md:pt-24'>
        <Eyebrow className='mb-5'>FAQ</Eyebrow>
        <TwoToneHeading lead='Questions, answered.' trail='Before you send the first link.' />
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
          {FAQ_ITEMS.map((item, index) => (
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
