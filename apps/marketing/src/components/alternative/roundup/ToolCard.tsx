import { RiCheckLine, RiSubtractLine } from '@remixicon/react';
import { PillLink } from '@/components/landing/primitives';
import { siteConfig } from '@/lib/siteConfig';
import type { ToolProfile } from '@/lib/toolsDatabase';
import { cx } from '@/lib/utils';
import { OurPick } from './OurPick';
import { ToolLogo } from './ToolLogo';

const Label = ({ children }: { children: string }) => (
  <h4 className='mb-3 text-xs font-medium uppercase tracking-[0.06em] text-gray-500'>{children}</h4>
);

const Stat = ({ label, value }: { label: string; value: string }) => (
  <div>
    <p className='text-xs text-gray-500'>{label}</p>
    <p className='mt-1 text-sm font-medium text-gray-950'>{value}</p>
  </div>
);

export const ToolCard = ({ tool, rank }: { tool: ToolProfile; rank: number }) => (
  <article
    className={cx(
      'rounded-2xl p-6 md:p-8',
      tool.isUs ? 'bg-[#f6f7f9]' : 'bg-white ring-1 ring-inset ring-gray-200'
    )}
  >
    <div className='flex items-start justify-between gap-4'>
      <div className='flex items-start gap-4'>
        <ToolLogo tool={tool} className='size-12' />
        <div>
          <div className='flex flex-wrap items-center gap-2'>
            <span className='text-sm tabular-nums text-gray-400'>{rank}.</span>
            <h3 className='text-xl font-medium tracking-tight text-gray-950'>{tool.name}</h3>
            {tool.isUs && <OurPick />}
          </div>
          <p className='mt-1 text-sm text-gray-500'>{tool.bestForTag}</p>
        </div>
      </div>
      {tool.rating && (
        <div className='shrink-0 text-right'>
          <p className='text-xl font-medium tabular-nums text-gray-950'>
            {tool.rating.score.toFixed(1)}
          </p>
          <p className='text-xs text-gray-500'>
            {tool.rating.source}
            {tool.rating.count ? ` · ${tool.rating.count}+` : ''}
          </p>
        </div>
      )}
    </div>

    <div className='mt-6 grid grid-cols-2 gap-4 border-y border-gray-200 py-4 sm:grid-cols-3'>
      <Stat label='Starting price' value={tool.startingPrice} />
      <Stat label='Free option' value={tool.freeOption} />
      <Stat label='Ideal for' value={tool.idealTeamSize} />
    </div>

    <div className='border-b border-gray-200 py-6'>
      <Label>Key features</Label>
      <ul className='grid gap-x-6 gap-y-2 sm:grid-cols-2'>
        {tool.keyFeatures.map((feature) => (
          <li key={feature} className='flex gap-2 text-sm text-gray-700'>
            <RiCheckLine className='mt-0.5 size-4 shrink-0 text-gray-400' aria-hidden='true' />
            {feature}
          </li>
        ))}
      </ul>
    </div>

    <div className='grid gap-x-8 gap-y-6 py-6 sm:grid-cols-2'>
      <div>
        <Label>Pros</Label>
        <ul className='space-y-2'>
          {tool.pros.map((pro) => (
            <li key={pro} className='flex gap-2 text-sm text-gray-700'>
              <RiCheckLine className='mt-0.5 size-4 shrink-0 text-emerald-600' aria-hidden='true' />
              {pro}
            </li>
          ))}
        </ul>
      </div>
      <div>
        <Label>Cons</Label>
        <ul className='space-y-2'>
          {tool.cons.map((con) => (
            <li key={con} className='flex gap-2 text-sm text-gray-500'>
              <RiSubtractLine className='mt-0.5 size-4 shrink-0 text-gray-400' aria-hidden='true' />
              {con}
            </li>
          ))}
        </ul>
      </div>
    </div>

    <div className='border-t border-gray-200 pt-6'>
      <p className='text-sm leading-relaxed text-gray-500'>
        <span className='font-medium text-gray-950'>Best for: </span>
        {tool.bestForParagraph}
      </p>
      <div className='mt-5'>
        {tool.isUs ? (
          <PillLink href={siteConfig.external.getStarted} variant='accent' arrow>
            Get started free
          </PillLink>
        ) : (
          tool.website && (
            <a
              href={tool.website}
              target='_blank'
              rel='noopener noreferrer nofollow'
              className='inline-flex h-10 items-center rounded-full bg-white px-4 text-sm font-medium text-gray-950 ring-1 ring-inset ring-gray-200 transition-colors hover:bg-gray-50'
            >
              Visit {tool.name} ↗
            </a>
          )
        )}
      </div>
    </div>
  </article>
);
