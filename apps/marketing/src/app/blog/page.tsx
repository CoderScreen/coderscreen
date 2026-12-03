import { RiArrowRightLine } from '@remixicon/react';
import dayjs from 'dayjs';
import Image from 'next/image';
import Link from 'next/link';
import { BlogPostGrid } from '@/components/blog/BlogPostGrid';
import { Eyebrow, Frame, TwoToneHeading } from '@/components/landing/primitives';
import { getBlogPosts } from '@/lib/blog';
import { buildBreadcrumbSchema } from '@/lib/breadcrumbs';

export const metadata = {
  title: 'Blog - CoderScreen',
  description:
    'Read our latest articles about coding interviews, technical assessments, and engineering best practices.',
  alternates: {
    canonical: 'https://coderscreen.com/blog',
  },
  openGraph: {
    url: 'https://coderscreen.com/blog',
  },
};

export default function BlogPage() {
  const posts = getBlogPosts();
  const [featured, ...rest] = posts;

  const breadcrumbSchema = buildBreadcrumbSchema([
    { name: 'Home', href: '/' },
    { name: 'Blog', href: '/blog' },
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
          <Eyebrow className='mb-5'>Blog</Eyebrow>
          <TwoToneHeading
            as='h1'
            lead='How we build CoderScreen.'
            trail='And what we are learning about hiring.'
          />
          <p className='mt-6 max-w-2xl text-pretty text-lg leading-relaxed text-gray-500'>
            Deep dives on how we build CoderScreen, plus what we&apos;re learning about coding
            interviews and technical hiring.
          </p>
        </header>
      </Frame>

      {posts.length === 0 ? (
        <Frame>
          <p className='px-6 py-20 text-center text-lg text-gray-500'>
            No posts yet. Check back soon.
          </p>
        </Frame>
      ) : (
        <>
          {featured && (
            <Frame>
              <Link
                href={`/blog/${featured.slug}`}
                className='group grid grid-cols-1 items-center gap-8 px-6 py-12 md:px-10 lg:grid-cols-[1.3fr_1fr] lg:gap-12'
              >
                {featured.image && (
                  <div className='aspect-[2/1] w-full overflow-hidden rounded-2xl bg-gray-100 ring-1 ring-inset ring-gray-200'>
                    <Image
                      src={featured.image}
                      alt={featured.title}
                      width={1200}
                      height={600}
                      priority
                      className='h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]'
                    />
                  </div>
                )}
                <div>
                  <Eyebrow className='mb-4'>Latest</Eyebrow>
                  <h2 className='text-balance text-2xl font-medium leading-tight tracking-[-0.025em] text-gray-950 transition-colors group-hover:text-primary md:text-[32px]'>
                    {featured.title}
                  </h2>
                  {featured.description && (
                    <p className='mt-4 text-pretty leading-relaxed text-gray-500'>
                      {featured.description}
                    </p>
                  )}
                  <div className='mt-5 flex items-center gap-2 text-sm text-gray-500'>
                    <time dateTime={featured.date}>
                      {dayjs(featured.date).format('MMMM D, YYYY')}
                    </time>
                    {featured.author && (
                      <>
                        <span aria-hidden='true'>·</span>
                        <span>{featured.author}</span>
                      </>
                    )}
                  </div>
                  <span className='mt-6 inline-flex items-center gap-1 text-sm font-medium text-gray-950'>
                    Read article
                    <RiArrowRightLine className='size-3.5 transition-transform group-hover:translate-x-0.5' />
                  </span>
                </div>
              </Link>
            </Frame>
          )}

          {rest.length > 0 && (
            <Frame>
              <BlogPostGrid posts={rest} />
            </Frame>
          )}
        </>
      )}
    </div>
  );
}
