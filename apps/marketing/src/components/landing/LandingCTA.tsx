import { RiCheckLine, RiGithubFill } from '@remixicon/react';
import { siteConfig } from '@/lib/siteConfig';
import { AsciiLogo } from './AsciiLogo';
import { Frame, PillLink, TwoToneHeading } from './primitives';

const POINTS = [
  'Candidates join from a link',
  'Nothing for candidates to install',
  'Free plan, no credit card',
];

export const LandingCTA = () => (
  <Frame>
    <div className='grid grid-cols-1 items-center gap-10 px-6 py-20 md:px-10 lg:grid-cols-[1fr_auto]'>
      <div>
        <TwoToneHeading
          lead='Run your next interview on CoderScreen.'
          trail='Set up in minutes. Free to start.'
          className='max-w-2xl'
        />
        <div className='mt-8 flex flex-col gap-3 sm:flex-row'>
          <PillLink href={siteConfig.external.getStarted} variant='accent' arrow>
            Get started free
          </PillLink>
          <PillLink href={siteConfig.external.githubRepo} variant='outline' external>
            <RiGithubFill className='size-4' aria-hidden='true' />
            Star on GitHub
          </PillLink>
        </div>
      </div>
      <div className='mx-auto w-[220px] md:w-[260px] lg:mr-6'>
        <AsciiLogo />
      </div>
    </div>

    <ul className='grid grid-cols-1 gap-px border-t border-gray-200 bg-gray-200 sm:grid-cols-3'>
      {POINTS.map((point) => (
        <li
          key={point}
          className='flex items-center gap-2 bg-white px-6 py-4 text-sm text-gray-600 md:px-10'
        >
          <RiCheckLine className='size-4 text-primary' aria-hidden='true' />
          {point}
        </li>
      ))}
    </ul>
  </Frame>
);
