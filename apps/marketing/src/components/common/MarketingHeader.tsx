'use client';

import { RiCloseLine, RiGithubFill, RiMenuLine } from '@remixicon/react';
import Link from 'next/link';
import { useState } from 'react';
import { Logo } from '@/components/common/Logo';
import { PillLink } from '@/components/landing/primitives';
import { siteConfig } from '@/lib/siteConfig';

const NAV_LINKS = [
  { label: 'Platform', href: '/#platform' },
  { label: 'How it works', href: '/#how-it-works' },
  { label: 'Pricing', href: '/#pricing' },
  { label: 'Blog', href: '/blog' },
  { label: 'Changelog', href: '/changelog' },
];

export const MarketingHeader = () => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  return (
    <header className='sticky top-0 z-50 border-b border-gray-200 bg-white/85 backdrop-blur-md'>
      <div className='mx-auto flex h-16 max-w-6xl items-center justify-between px-4 md:px-6'>
        <Link href={siteConfig.home} className='flex shrink-0 items-center gap-1.5'>
          <Logo className='size-6 text-primary' />
          <span className='text-lg font-semibold tracking-tight text-gray-950'>CoderScreen</span>
        </Link>

        <nav className='hidden items-center gap-7 md:flex' aria-label='Main navigation'>
          {NAV_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className='text-sm text-gray-600 transition-colors hover:text-gray-950'
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className='hidden items-center gap-2 md:flex'>
          <a
            href={siteConfig.external.login}
            className='px-3 text-sm text-gray-600 transition-colors hover:text-gray-950'
          >
            Sign in
          </a>
          <PillLink href={siteConfig.external.githubRepo} variant='light' external>
            <RiGithubFill className='size-4' aria-hidden='true' />
            GitHub
          </PillLink>
          <PillLink href={siteConfig.external.getStarted} variant='accent'>
            Get started
          </PillLink>
        </div>

        <button
          type='button'
          onClick={() => setIsMenuOpen((open) => !open)}
          className='rounded-full p-2 text-gray-700 hover:bg-gray-100 md:hidden'
          aria-expanded={isMenuOpen}
          aria-controls='mobile-menu'
          aria-label={isMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
        >
          {isMenuOpen ? (
            <RiCloseLine className='size-5' aria-hidden='true' />
          ) : (
            <RiMenuLine className='size-5' aria-hidden='true' />
          )}
        </button>
      </div>

      {isMenuOpen && (
        <nav
          id='mobile-menu'
          className='border-t border-gray-200 bg-white px-4 pb-5 pt-2 md:hidden'
          aria-label='Mobile navigation'
        >
          {NAV_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={() => setIsMenuOpen(false)}
              className='block py-2.5 text-base text-gray-700 hover:text-gray-950'
            >
              {link.label}
            </Link>
          ))}
          <div className='mt-3 flex flex-wrap gap-2 border-t border-gray-200 pt-4'>
            <PillLink href={siteConfig.external.getStarted} variant='accent'>
              Get started
            </PillLink>
            <PillLink href={siteConfig.external.login} variant='light'>
              Sign in
            </PillLink>
            <PillLink href={siteConfig.external.githubRepo} variant='outline' external>
              <RiGithubFill className='size-4' aria-hidden='true' />
              GitHub
            </PillLink>
          </div>
        </nav>
      )}
    </header>
  );
};
