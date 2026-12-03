import { RiCheckLine } from '@remixicon/react';
import type { ReactNode } from 'react';
import { Eyebrow, PillLink, sentence } from '@/components/landing/primitives';
import { siteConfig } from '@/lib/siteConfig';
import { cx } from '@/lib/utils';

const TRUST = ['Free plan, no credit card', 'Open source and self-hostable', 'Published pricing'];

/**
 * Hero for every marketing page other than the landing page: label, two-tone
 * headline, description and the standard calls to action. With an `aside` it
 * becomes a two-column layout.
 */
export const PageHero = ({
  eyebrow,
  title,
  trail,
  description,
  primaryLabel = 'Get started free',
  secondary,
  aside,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  trail?: string;
  description?: ReactNode;
  primaryLabel?: string;
  secondary?: { href: string; label: string };
  aside?: ReactNode;
}) => {
  const centered = !aside;
  return (
    <section className='bg-white'>
      <div
        className={cx(
          'mx-auto px-6 pb-16 pt-14 md:pb-20 md:pt-20',
          centered
            ? 'max-w-4xl text-center'
            : 'grid max-w-6xl items-center gap-12 md:px-10 lg:grid-cols-[1.1fr_1fr] lg:gap-16'
        )}
      >
        <div>
          {eyebrow && <Eyebrow className='mb-4'>{eyebrow}</Eyebrow>}
          <h1
            className={cx(
              'text-balance font-medium leading-[1] tracking-[-0.04em] text-gray-950',
              centered ? 'text-5xl md:text-[64px]' : 'text-4xl md:text-[52px]'
            )}
          >
            {typeof title === 'string' ? sentence(title) : title}
            {trail && (
              <>
                {' '}
                <span className='text-gray-400'>{sentence(trail)}</span>
              </>
            )}
          </h1>
          {description && (
            <p
              className={cx(
                'mt-6 max-w-2xl text-pretty text-lg leading-relaxed text-gray-500',
                centered && 'mx-auto'
              )}
            >
              {description}
            </p>
          )}
          <div
            className={cx(
              'mt-8 flex flex-col gap-3 sm:flex-row',
              centered ? 'items-center justify-center' : 'items-start'
            )}
          >
            <PillLink href={siteConfig.external.getStarted} variant='dark' arrow>
              {primaryLabel}
            </PillLink>
            {secondary && (
              <PillLink href={secondary.href} variant='light'>
                {secondary.label}
              </PillLink>
            )}
          </div>
          <ul
            className={cx(
              'mt-6 flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-gray-500',
              centered && 'justify-center'
            )}
          >
            {TRUST.map((item) => (
              <li key={item} className='flex items-center gap-1.5'>
                <RiCheckLine className='size-3.5 text-primary' aria-hidden='true' />
                {item}
              </li>
            ))}
          </ul>
        </div>
        {aside && <div>{aside}</div>}
      </div>
    </section>
  );
};
