'use client';

import { RiGithubLine, RiLinkedinBoxLine, RiTwitterXLine } from '@remixicon/react';
import React from 'react';
import { Logo } from '@/components/common/Logo';
import { siteConfig } from '@/lib/siteConfig';

export const MarketingFooter: React.FC = () => {
  const scrollToSection = (sectionId: string) => {
    const element = document.getElementById(sectionId);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <footer className='bg-white text-gray-700 border-t '>
      <div className='max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12'>
        <div className='grid grid-cols-1 md:grid-cols-6 gap-8'>
          {/* Company Info */}
          <div className='col-span-1 md:col-span-3'>
            <div className='flex items-center mb-4'>
              <Logo className='w-6 h-6 text-primary mr-1' />
              <h3 className='text-lg font-semibold tracking-tight text-gray-950'>CoderScreen</h3>
            </div>
            <p className='text-sm leading-relaxed text-gray-500 mb-4 max-w-sm'>
              The ultimate platform for technical interviews. Conduct real-time coding interviews,
              collaborate with candidates, and make better hiring decisions.
            </p>
            <div className='flex space-x-4'>
              <a
                href={siteConfig.external.x}
                className='text-gray-500 hover:text-gray-700 transition-colors'
                aria-label='Follow us on Twitter'
              >
                <RiTwitterXLine aria-hidden='true' />
              </a>
              <a
                href={siteConfig.external.linkedin}
                className='text-gray-500 hover:text-gray-700 transition-colors'
                aria-label='Connect with us on LinkedIn'
              >
                <RiLinkedinBoxLine aria-hidden='true' />
              </a>
              <a
                href={siteConfig.external.githubRepo}
                target='_blank'
                rel='noopener noreferrer'
                className='text-gray-500 hover:text-gray-700 transition-colors'
                aria-label='View our GitHub repository'
              >
                <RiGithubLine aria-hidden='true' />
              </a>
            </div>
          </div>

          {/* Navigation Links */}
          <div>
            <h4 className='mb-4 text-xs font-medium uppercase tracking-[0.06em] text-gray-500'>
              Product
            </h4>
            <ul className='space-y-2'>
              <li>
                <a
                  href='/live-interviews'
                  className='text-sm text-gray-600 hover:text-gray-950 transition-colors cursor-pointer'
                >
                  Live Interviews
                </a>
              </li>
              <li>
                <a
                  href='/assessments'
                  className='text-sm text-gray-600 hover:text-gray-950 transition-colors cursor-pointer'
                >
                  Assessments
                </a>
              </li>
              <li>
                <button
                  onClick={() => scrollToSection('pricing')}
                  className='text-sm text-gray-600 hover:text-gray-950 transition-colors text-left w-full'
                  type='button'
                >
                  Pricing
                </button>
              </li>
              <li>
                <a
                  href='/blog'
                  className='text-sm text-gray-600 hover:text-gray-950 transition-colors cursor-pointer'
                >
                  Blog
                </a>
              </li>
              <li>
                <a
                  href='/changelog'
                  className='text-sm text-gray-600 hover:text-gray-950 transition-colors cursor-pointer'
                >
                  Changelog
                </a>
              </li>
              <li>
                <a
                  href='/roadmap'
                  className='text-sm text-gray-600 hover:text-gray-950 transition-colors cursor-pointer'
                >
                  Roadmap
                </a>
              </li>
              <li>
                <a
                  href={siteConfig.external.getStarted}
                  className='text-sm text-gray-600 hover:text-gray-950 transition-colors cursor-pointer'
                >
                  Get Started
                </a>
              </li>
            </ul>
          </div>

          {/* Alternative Links */}
          <div>
            <h4 className='mb-4 text-xs font-medium uppercase tracking-[0.06em] text-gray-500'>
              Alternatives
            </h4>
            <ul className='space-y-2'>
              <li>
                <a
                  href='/coderpad-alternative'
                  className='text-sm text-gray-600 hover:text-gray-950 transition-colors cursor-pointer'
                >
                  vs CoderPad
                </a>
              </li>
              <li>
                <a
                  href='/hackerrank-alternative'
                  className='text-sm text-gray-600 hover:text-gray-950 transition-colors cursor-pointer'
                >
                  vs HackerRank
                </a>
              </li>
              <li>
                <a
                  href='/codesignal-alternative'
                  className='text-sm text-gray-600 hover:text-gray-950 transition-colors cursor-pointer'
                >
                  vs CodeSignal
                </a>
              </li>
              <li>
                <a
                  href='/coderbyte-alternative'
                  className='text-sm text-gray-600 hover:text-gray-950 transition-colors cursor-pointer'
                >
                  vs Coderbyte
                </a>
              </li>
              <li>
                <a
                  href='/leetcode-alternative'
                  className='text-sm text-gray-600 hover:text-gray-950 transition-colors cursor-pointer'
                >
                  vs LeetCode
                </a>
              </li>
              <li>
                <a
                  href='/karat-alternative'
                  className='text-sm text-gray-600 hover:text-gray-950 transition-colors cursor-pointer'
                >
                  vs Karat
                </a>
              </li>
              <li>
                <a
                  href='/testgorilla-alternative'
                  className='text-sm text-gray-600 hover:text-gray-950 transition-colors cursor-pointer'
                >
                  vs TestGorilla
                </a>
              </li>
            </ul>
          </div>

          {/* Compare Links */}
          <div>
            <h4 className='mb-4 text-xs font-medium uppercase tracking-[0.06em] text-gray-500'>
              Compare
            </h4>
            <ul className='space-y-2'>
              <li>
                <a
                  href='/compare/coderpad-vs-hackerrank'
                  className='text-sm text-gray-600 hover:text-gray-950 transition-colors cursor-pointer'
                >
                  CoderPad vs HackerRank
                </a>
              </li>
              <li>
                <a
                  href='/compare/coderbyte-vs-hackerrank'
                  className='text-sm text-gray-600 hover:text-gray-950 transition-colors cursor-pointer'
                >
                  Coderbyte vs HackerRank
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className='mt-12 border-t pt-6'>
          <a
            href='/privacy'
            className='text-sm text-gray-600 hover:text-gray-950 transition-colors'
          >
            Privacy policy
          </a>
        </div>
      </div>
    </footer>
  );
};
