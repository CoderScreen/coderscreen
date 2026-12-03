import { RiCheckLine } from '@remixicon/react';
import Image from 'next/image';
import { siteConfig } from '@/lib/siteConfig';
import { HalftoneField } from './HalftoneField';
import { Eyebrow, PillLink, WINDOW_SHADOW } from './primitives';

export const LandingHero = () => {
  return (
    <>
      <section className='bg-white'>
        <div className='relative z-10 mx-auto max-w-4xl px-6 pt-12 text-center md:pt-16'>
          <Eyebrow className='mb-4'>For engineering teams that are hiring</Eyebrow>

          <h1 className='text-balance text-5xl font-medium leading-[0.95] tracking-[-0.045em] text-gray-950 sm:text-6xl md:text-[76px]'>
            Coding interviews
            <br />
            that don’t break.
          </h1>

          <p className='mx-auto mt-6 max-w-2xl text-pretty text-lg leading-relaxed text-gray-500 md:text-xl'>
            Live coding interviews and take-home assessments for teams hiring engineers. Up and
            running in minutes, for less than CoderPad or HackerRank, and candidates join from a
            link with nothing to install.
          </p>

          <div className='mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row'>
            <PillLink href={siteConfig.external.getStarted} variant='dark' arrow>
              Get started free
            </PillLink>
            <PillLink href='#platform' variant='light'>
              See how it works
            </PillLink>
          </div>

          <ul className='mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-[13px] text-gray-500'>
            {[
              'Free plan, no credit card',
              'Open source and self-hostable',
              'Published pricing',
            ].map((item) => (
              <li key={item} className='flex items-center gap-1.5'>
                <RiCheckLine className='size-3.5 text-primary' aria-hidden='true' />
                {item}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <div className='relative mt-8 md:mt-10'>
        <div className='absolute inset-x-0 top-0 h-[420px] md:h-[560px]'>
          <HalftoneField />
        </div>

        <div className='relative z-10 mx-auto max-w-6xl px-4 pt-24 md:px-10 md:pt-32'>
          <div
            className={`relative mx-auto max-h-[260px] overflow-hidden rounded-t-xl bg-white sm:max-h-[420px] md:max-h-[580px] ${WINDOW_SHADOW}`}
          >
            <div className='flex h-9 items-center gap-1.5 border-b border-gray-100 bg-gray-50 px-4'>
              <span className='size-2.5 rounded-full bg-gray-200' />
              <span className='size-2.5 rounded-full bg-gray-200' />
              <span className='size-2.5 rounded-full bg-gray-200' />
            </div>
            <Image
              src='/coderscreen-hero.webp'
              alt='A live CoderScreen interview: the question on the left, a shared TypeScript editor and test results on the right'
              width={1920}
              height={1080}
              className='h-auto w-full'
              priority
            />
            <div className='pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-white to-transparent' />
          </div>
        </div>
      </div>
    </>
  );
};
