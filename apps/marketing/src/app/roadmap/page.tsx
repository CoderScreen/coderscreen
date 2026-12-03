import { RiArrowRightLine, RiGithubLine, RiMailLine } from '@remixicon/react';
import dayjs from 'dayjs';
import Link from 'next/link';
import { ChangelogTagBadge } from '@/components/changelog/ChangelogTagBadge';
import {
  Eyebrow,
  Frame,
  PillLink,
  SectionHeader,
  TwoToneHeading,
} from '@/components/landing/primitives';
import { buildBreadcrumbSchema } from '@/lib/breadcrumbs';
import { getChangelogEntries } from '@/lib/changelog';
import {
  type RoadmapStatus,
  roadmapColumns,
  roadmapItems,
  roadmapUpdatedAt,
} from '@/lib/roadmapConfig';
import { siteConfig } from '@/lib/siteConfig';
import { cx } from '@/lib/utils';

export const metadata = {
  title: 'Roadmap - CoderScreen',
  description:
    "What we're building next for CoderScreen: upcoming features for live coding interviews, coding assessments and integrations.",
  alternates: {
    canonical: 'https://coderscreen.com/roadmap',
  },
  openGraph: {
    url: 'https://coderscreen.com/roadmap',
  },
};

const STATUS_DOT: Record<RoadmapStatus, string> = {
  now: 'bg-blue-600',
  next: 'bg-gray-400',
  later: 'bg-gray-200',
};

export default function RoadmapPage() {
  const recentlyShipped = getChangelogEntries().slice(0, 4);

  const breadcrumbSchema = buildBreadcrumbSchema([
    { name: 'Home', href: '/' },
    { name: 'Roadmap', href: '/roadmap' },
  ]);

  return (
    <div className='min-h-screen bg-white'>
      <script
        type='application/ld+json'
        // biome-ignore lint/security/noDangerouslySetInnerHtml: needed for SEO schema
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />

      <Frame divider={false}>
        <header className='px-6 pb-14 pt-16 md:px-10 md:pt-20'>
          <Eyebrow className='mb-5'>Roadmap</Eyebrow>
          <TwoToneHeading as='h1' lead='What we are building.' trail='And what comes after.' />
          <p className='mt-6 max-w-2xl text-pretty text-lg leading-relaxed text-gray-500'>
            What we&apos;re working on and what&apos;s coming up. Plans change as we hear from teams
            using CoderScreen, so treat this as direction, not a promise.
          </p>
          <p className='mt-4 text-sm text-gray-500'>
            Last updated{' '}
            <time dateTime={roadmapUpdatedAt}>
              {dayjs(roadmapUpdatedAt).format('MMMM D, YYYY')}
            </time>
          </p>
        </header>
      </Frame>

      <Frame>
        <div className='grid gap-8 px-6 py-14 md:grid-cols-3 md:px-10'>
          {roadmapColumns.map((column) => {
            const items = roadmapItems.filter((item) => item.status === column.status);

            return (
              <section key={column.status}>
                <div className='mb-4'>
                  <h2 className='flex items-center gap-2 text-lg font-medium tracking-tight text-gray-950'>
                    <span className={cx('size-2 rounded-full', STATUS_DOT[column.status])} />
                    {column.title}
                    <span className='text-sm font-normal text-gray-400'>{items.length}</span>
                  </h2>
                  <p className='mt-1 text-sm text-gray-500'>{column.description}</p>
                </div>

                <ul className='space-y-3'>
                  {items.map((item) => (
                    <li key={item.title} className='rounded-2xl bg-[#f6f7f9] p-5'>
                      <span className='text-xs font-medium text-gray-500'>{item.area}</span>
                      <h3 className='mt-1 font-medium tracking-tight text-gray-950'>
                        {item.title}
                      </h3>
                      <p className='mt-1.5 text-sm leading-relaxed text-gray-500'>
                        {item.description}
                      </p>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      </Frame>

      {recentlyShipped.length > 0 && (
        <Frame>
          <div className='flex items-end justify-between gap-4 pr-6 md:pr-10'>
            <SectionHeader eyebrow='Recently shipped' lead='Already out.' />
            <Link
              href='/changelog'
              className='group mb-12 inline-flex shrink-0 items-center gap-1 text-sm font-medium text-gray-950 hover:text-primary'
            >
              Full changelog
              <RiArrowRightLine className='size-4 transition-transform group-hover:translate-x-0.5' />
            </Link>
          </div>
          <div className='grid gap-3 px-6 pb-20 sm:grid-cols-2 md:px-10'>
            {recentlyShipped.map((entry) => (
              <Link
                key={entry.slug}
                href={`/changelog#${entry.slug}`}
                className='group block rounded-2xl p-5 ring-1 ring-inset ring-gray-200 transition-colors hover:bg-[#f6f7f9]'
              >
                <div className='flex flex-wrap items-center gap-2'>
                  <time dateTime={entry.date} className='text-xs text-gray-500'>
                    {dayjs(entry.date).format('MMMM D, YYYY')}
                  </time>
                  {entry.tags.map((tag) => (
                    <ChangelogTagBadge key={tag} tag={tag} />
                  ))}
                </div>
                <h3 className='mt-2 font-medium tracking-tight text-gray-950 group-hover:text-primary'>
                  {entry.title}
                </h3>
                {entry.summary && (
                  <p className='mt-1 text-sm text-gray-500 line-clamp-2'>{entry.summary}</p>
                )}
              </Link>
            ))}
          </div>
        </Frame>
      )}

      <Frame>
        <section className='px-6 py-16 md:px-10'>
          <h2 className='text-2xl font-medium tracking-[-0.025em] text-gray-950'>
            Missing something?
          </h2>
          <p className='mt-3 max-w-2xl text-pretty leading-relaxed text-gray-500'>
            Most of this list came from teams telling us what got in their way. If something you
            need isn&apos;t here, open an issue on GitHub or email us.
          </p>
          <div className='mt-6 flex flex-wrap gap-2'>
            <PillLink href={`${siteConfig.external.githubRepo}/issues/new`} variant='dark' external>
              <RiGithubLine className='size-4' aria-hidden='true' />
              Open a GitHub issue
            </PillLink>
            <PillLink href={siteConfig.external.featureRequest} variant='outline'>
              <RiMailLine className='size-4' aria-hidden='true' />
              Email a feature request
            </PillLink>
          </div>
        </section>
      </Frame>
    </div>
  );
}
