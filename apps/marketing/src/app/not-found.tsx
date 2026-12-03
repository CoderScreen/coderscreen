'use client';

import { RiArrowLeftLine } from '@remixicon/react';
import Link from 'next/link';
import { Eyebrow, Frame, PillLink, TwoToneHeading } from '@/components/landing/primitives';
import { siteConfig } from '@/lib/siteConfig';

const LINKS = [
  { href: '/#platform', label: 'Platform' },
  { href: '/#pricing', label: 'Pricing' },
  { href: '/live-interviews', label: 'Live interviews' },
  { href: '/assessments', label: 'Assessments' },
  { href: '/blog', label: 'Blog' },
  { href: '/changelog', label: 'Changelog' },
];

export default function NotFound() {
  return (
    <Frame divider={false}>
      <section className='mx-auto max-w-3xl px-6 py-24 text-center md:py-32'>
        <Eyebrow className='mb-5'>404</Eyebrow>
        <TwoToneHeading
          as='h1'
          lead='This page doesn’t exist.'
          trail='It may have moved, or the link is wrong.'
          className='mx-auto'
        />

        <div className='mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row'>
          <PillLink href={siteConfig.home} variant='dark'>
            Go to the homepage
          </PillLink>
          <PillLink href={siteConfig.external.getStarted} variant='light'>
            Get started free
          </PillLink>
        </div>

        <div className='mt-14 border-t border-gray-200 pt-8'>
          <p className='text-sm text-gray-500'>Maybe you were looking for one of these:</p>
          <ul className='mt-4 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm'>
            {LINKS.map((link) => (
              <li key={link.href}>
                <Link href={link.href} className='font-medium text-gray-950 hover:text-primary'>
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
          <button
            type='button'
            onClick={() => window.history.back()}
            className='mx-auto mt-8 flex items-center gap-1 text-sm text-gray-500 transition-colors hover:text-gray-950'
          >
            <RiArrowLeftLine className='size-4' aria-hidden='true' />
            Go back
          </button>
        </div>
      </section>
    </Frame>
  );
}
