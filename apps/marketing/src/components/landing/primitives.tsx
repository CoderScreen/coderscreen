import { RiArrowRightLine } from '@remixicon/react';
import type { ReactNode } from 'react';
import { cx } from '@/lib/utils';

const Crosshair = ({ className }: { className?: string }) => (
  <span
    aria-hidden='true'
    className={cx(
      'pointer-events-none absolute z-20 hidden size-[9px] md:block',
      'before:absolute before:left-1/2 before:top-0 before:h-full before:w-px before:-translate-x-1/2 before:bg-gray-400',
      'after:absolute after:left-0 after:top-1/2 after:h-px after:w-full after:-translate-y-1/2 after:bg-gray-400',
      className
    )}
  />
);

/**
 * Full-bleed horizontal rule on top, vertical rails on the container edges,
 * and a crosshair where they meet.
 */
export const Frame = ({
  id,
  children,
  className,
  innerClassName,
  divider = true,
}: {
  id?: string;
  children: ReactNode;
  className?: string;
  innerClassName?: string;
  divider?: boolean;
}) => (
  <section id={id} className={cx('relative', divider && 'border-t border-gray-200', className)}>
    <div className={cx('relative mx-auto max-w-6xl border-x border-gray-200', innerClassName)}>
      {divider && (
        <>
          <Crosshair className='-left-[5px] -top-[5px]' />
          <Crosshair className='-right-[5px] -top-[5px]' />
        </>
      )}
      {children}
    </div>
  </section>
);

export const Eyebrow = ({ children, className }: { children: ReactNode; className?: string }) => (
  <p className={cx('text-xs font-medium uppercase tracking-[0.06em] text-gray-500', className)}>
    {children}
  </p>
);

export const TwoToneHeading = ({
  as: Tag = 'h2',
  lead,
  trail,
  className,
}: {
  as?: 'h1' | 'h2' | 'h3';
  lead: ReactNode;
  trail?: ReactNode;
  className?: string;
}) => (
  <Tag
    className={cx(
      'text-balance text-4xl font-medium leading-[1.05] tracking-[-0.035em] text-gray-950 md:text-5xl',
      className
    )}
  >
    {lead}
    {trail && (
      <>
        <br className='hidden sm:block' /> <span className='text-gray-400'>{trail}</span>
      </>
    )}
  </Tag>
);

type PillVariant = 'dark' | 'light' | 'accent' | 'outline';

const PILL_VARIANTS: Record<PillVariant, string> = {
  dark: 'bg-gray-950 text-white shadow-[inset_0_1px_0_#ffffff24,0_1px_2px_#0a0c103d] hover:bg-gray-800',
  light: 'bg-gray-100 text-gray-950 hover:bg-gray-200/80',
  accent:
    'bg-primary text-white shadow-[inset_0_1px_0_#ffffff33,0_1px_2px_#0a0c103d] hover:bg-primary/90',
  outline: 'bg-white text-gray-950 ring-1 ring-inset ring-gray-200 hover:bg-gray-50',
};

export const PillLink = ({
  href,
  children,
  variant = 'dark',
  arrow = false,
  external = false,
  className,
}: {
  href: string;
  children: ReactNode;
  variant?: PillVariant;
  arrow?: boolean;
  external?: boolean;
  className?: string;
}) => (
  <a
    href={href}
    {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
    className={cx(
      'group inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-sm font-medium transition-colors',
      PILL_VARIANTS[variant],
      className
    )}
  >
    {children}
    {arrow && (
      <RiArrowRightLine className='size-4 transition-transform group-hover:translate-x-0.5' />
    )}
  </a>
);

export const TextLink = ({
  href,
  children,
  className,
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) => (
  <a
    href={href}
    className={cx(
      'group inline-flex items-center gap-1 text-sm font-medium text-gray-950 hover:text-primary',
      className
    )}
  >
    {children}
    <RiArrowRightLine className='size-3.5 transition-transform group-hover:translate-x-0.5' />
  </a>
);

/** Soft gray tile that UI mockups sit on. */
export const Surface = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div className={cx('relative overflow-hidden rounded-2xl bg-[#f4f5f7]', className)}>
    {children}
  </div>
);

export const WINDOW_SHADOW =
  'shadow-[0_0_0_1px_#0a0c1014,0_1px_1px_#0a0c1008,0_24px_48px_-12px_#0a0c1024,0_64px_120px_-32px_#0a0c1038]';

export const CARD_SHADOW =
  'shadow-[0_0_0_1px_#0a0c1012,0_1px_2px_#0a0c100a,0_12px_32px_-12px_#0a0c1024]';

/** Adds a closing period so config titles read like the two-tone headings. */
export const sentence = (text: string) => (/[.!?]$/.test(text.trim()) ? text : `${text}.`);

/** The standard section opener: label, two-tone heading, optional side note. */
export const SectionHeader = ({
  eyebrow,
  lead,
  trail,
  description,
  center = false,
}: {
  eyebrow?: ReactNode;
  lead: ReactNode;
  trail?: ReactNode;
  description?: ReactNode;
  center?: boolean;
}) => (
  <div
    className={cx(
      'px-6 pb-12 pt-20 md:px-10 md:pt-24',
      center
        ? 'text-center'
        : description && 'flex flex-col justify-between gap-6 lg:flex-row lg:items-end'
    )}
  >
    <div>
      {eyebrow && <Eyebrow className='mb-5'>{eyebrow}</Eyebrow>}
      <TwoToneHeading lead={lead} trail={trail} className={cx('max-w-3xl', center && 'mx-auto')} />
    </div>
    {description && (
      <p
        className={cx(
          'max-w-sm text-pretty text-gray-500',
          center ? 'mx-auto mt-5 max-w-2xl' : 'lg:pb-1.5'
        )}
      >
        {description}
      </p>
    )}
  </div>
);

/** A bordered grid of text tiles (title + description), Tolt integrations style. */
export const TileGrid = ({
  items,
  columns = 3,
}: {
  items: { title: string; description: string; icon?: ReactNode }[];
  columns?: 2 | 3 | 4;
}) => (
  <ul
    className={cx(
      'grid grid-cols-1 gap-px border-y border-gray-200 bg-gray-200 sm:grid-cols-2',
      columns === 3 && 'lg:grid-cols-3',
      columns === 4 && 'lg:grid-cols-4'
    )}
  >
    {items.map((item) => (
      <li key={item.title} className='bg-white px-6 py-8 md:px-8'>
        {item.icon && <div className='mb-5'>{item.icon}</div>}
        <h3 className='text-[15px] font-medium tracking-tight text-gray-950'>{item.title}</h3>
        <p className='mt-1.5 text-sm leading-relaxed text-gray-500'>{item.description}</p>
      </li>
    ))}
  </ul>
);
