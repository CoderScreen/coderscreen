import dayjs from 'dayjs';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { MDXRemote } from 'next-mdx-remote/rsc';
import rehypeHighlight from 'rehype-highlight';
import remarkGfm from 'remark-gfm';
import { useMDXComponents } from '@/components/blog/MDXComponents';
import { Frame, SectionHeader } from '@/components/landing/primitives';
import { getAllBlogSlugs, getBlogPost, getRelatedPosts } from '@/lib/blog';
import { buildBreadcrumbSchema } from '@/lib/breadcrumbs';
import 'highlight.js/styles/github-dark.css';

const AUTHOR_AVATARS: Record<string, string> = {
  'Kuba Rogut': '/blog/author/kuba_rogut.png',
};

function AuthorAvatar({ name }: { name: string }) {
  const avatar = AUTHOR_AVATARS[name];

  if (avatar) {
    return (
      <Image
        src={avatar}
        alt={name}
        width={44}
        height={44}
        className='h-11 w-11 flex-shrink-0 rounded-full object-cover'
      />
    );
  }

  const initials = name
    .split(' ')
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase();

  return (
    <span className='flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-primary text-sm font-medium text-white'>
      {initials}
    </span>
  );
}

function getReadingTime(content: string): number {
  const words = content.trim().split(/\s+/).length;
  return Math.max(1, Math.ceil(words / 200));
}

function RelatedArticles({ slug, tags }: { slug: string; tags?: string[] }) {
  const related = getRelatedPosts(slug, tags, 3);

  if (related.length === 0) {
    return null;
  }

  return (
    <Frame>
      <SectionHeader eyebrow='Keep reading' lead='Related articles.' />
      <div className='grid gap-3 px-6 pb-20 md:grid-cols-3 md:px-10'>
        {related.map((post) => (
          <Link
            key={post.slug}
            href={`/blog/${post.slug}`}
            className='group block rounded-2xl p-6 ring-1 ring-inset ring-gray-200 transition-colors hover:bg-[#f6f7f9]'
          >
            <h3 className='mb-2 line-clamp-2 font-medium tracking-tight text-gray-950 group-hover:text-primary'>
              {post.title}
            </h3>
            {post.description && (
              <p className='text-sm text-gray-500 line-clamp-3'>{post.description}</p>
            )}
            <time className='block text-xs text-gray-400 mt-3' dateTime={post.date}>
              {dayjs(post.date).format('MMMM D, YYYY')}
            </time>
          </Link>
        ))}
      </div>
    </Frame>
  );
}

interface BlogPostPageProps {
  params: Promise<{
    slug: string;
  }>;
}

export async function generateStaticParams() {
  const slugs = getAllBlogSlugs();
  return slugs.map((slug) => ({
    slug,
  }));
}

export async function generateMetadata({ params }: BlogPostPageProps) {
  const { slug } = await params;
  const post = getBlogPost(slug);

  if (!post) {
    return {
      title: 'Post Not Found',
    };
  }

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://coderscreen.com';
  const postUrl = `${siteUrl}/blog/${slug}`;
  // Use the post's thumbnail as the OpenGraph/Twitter image (absolute URL for scrapers).
  const imageUrl = post.image
    ? post.image.startsWith('http')
      ? post.image
      : `${siteUrl}${post.image}`
    : `${siteUrl}/og-image.png`;

  // Generate keywords from tags and extract key terms from title
  const keywords = [
    ...(post.tags || []),
    'CoderScreen',
    'technical interviews',
    'coding assessments',
    'software engineering',
    'developer hiring',
  ].join(', ');

  return {
    title: `${post.title} | CoderScreen`,
    description: post.description || post.title,
    keywords,
    authors: [{ name: post.author || 'Kuba Rogut' }],
    creator: post.author || 'Kuba Rogut',
    publisher: 'CoderScreen',

    // Open Graph metadata for social sharing
    openGraph: {
      type: 'article',
      url: postUrl,
      title: post.title,
      description: post.description || post.title,
      siteName: 'CoderScreen Blog',
      images: [
        {
          url: imageUrl,
          width: 1200,
          height: 630,
          alt: post.title,
        },
      ],
      publishedTime: post.date,
      modifiedTime: post.updatedAt || post.date,
      authors: [post.author || 'Kuba Rogut'],
      tags: post.tags || [],
    },

    // Twitter Card metadata
    twitter: {
      card: 'summary_large_image',
      title: post.title,
      description: post.description || post.title,
      images: [imageUrl],
      creator: '@CoderScreen',
      site: '@CoderScreen',
    },

    // Canonical URL
    alternates: {
      canonical: postUrl,
    },

    // Additional metadata
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        'max-video-preview': -1,
        'max-image-preview': 'large',
        'max-snippet': -1,
      },
    },

    // Article metadata
    other: {
      'article:published_time': post.date,
      'article:modified_time': post.updatedAt || post.date,
      'article:author': post.author || 'Kuba Rogut',
      'article:section': 'Technology',
      'article:tag': post.tags?.join(', ') || '',
    },
  };
}

export default async function BlogPostPage({ params }: BlogPostPageProps) {
  const { slug } = await params;
  const post = getBlogPost(slug);

  if (!post) {
    notFound();
  }

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://coderscreen.com';
  const postUrl = `${siteUrl}/blog/${slug}`;
  // Use the post's thumbnail as the OpenGraph/Twitter image (absolute URL for scrapers).
  const imageUrl = post.image
    ? post.image.startsWith('http')
      ? post.image
      : `${siteUrl}${post.image}`
    : `${siteUrl}/og-image.png`;
  const author = post.author || 'Kuba Rogut';
  const readingTime = getReadingTime(post.content);

  const breadcrumbSchema = buildBreadcrumbSchema([
    { name: 'Home', href: '/' },
    { name: 'Blog', href: '/blog' },
    { name: post.title, href: `/blog/${slug}` },
  ]);

  const blogPostSchema = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.title,
    description: post.description || post.title,
    image: imageUrl,
    datePublished: post.date,
    dateModified: post.updatedAt || post.date,
    author: {
      '@type': 'Person',
      name: post.author || 'Kuba Rogut',
    },
    publisher: {
      '@type': 'Organization',
      name: 'CoderScreen',
      logo: {
        '@type': 'ImageObject',
        url: `${siteUrl}/logo.png`,
      },
    },
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': postUrl,
    },
    keywords: post.tags?.join(', '),
  };

  return (
    <div className='min-h-screen bg-white'>
      <script
        type='application/ld+json'
        // biome-ignore lint/security/noDangerouslySetInnerHtml: needed for SEO schema
        dangerouslySetInnerHTML={{ __html: JSON.stringify(blogPostSchema) }}
      />
      <script
        type='application/ld+json'
        // biome-ignore lint/security/noDangerouslySetInnerHtml: needed for SEO schema
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />
      <Frame divider={false}>
        <article className='mx-auto max-w-3xl px-6 pb-20 pt-12 md:pt-16'>
          <Link
            href='/blog'
            className='mb-10 inline-flex items-center text-sm font-medium text-gray-500 transition-colors hover:text-gray-950'
          >
            <svg
              className='w-4 h-4 mr-2'
              aria-hidden='true'
              fill='none'
              stroke='currentColor'
              viewBox='0 0 24 24'
            >
              <path
                strokeLinecap='round'
                strokeLinejoin='round'
                strokeWidth={2}
                d='M15 19l-7-7 7-7'
              />
            </svg>
            Back to Blog
          </Link>

          <header className='mb-10'>
            <h1 className='text-balance text-4xl font-medium leading-[1.05] tracking-[-0.035em] text-gray-950 sm:text-5xl'>
              {post.title}
            </h1>
            {post.description && (
              <p className='mt-5 text-pretty text-xl leading-8 text-gray-500'>{post.description}</p>
            )}
            <div className='mt-8 flex items-center gap-3'>
              <AuthorAvatar name={author} />
              <div className='text-sm'>
                <p className='font-medium text-gray-950'>{author}</p>
                <div className='flex items-center gap-2 text-gray-500'>
                  <time dateTime={post.date}>{dayjs(post.date).format('MMMM D, YYYY')}</time>
                  <span aria-hidden='true'>·</span>
                  <span>{readingTime} min read</span>
                </div>
              </div>
            </div>
          </header>

          <div className='prose prose-lg prose-gray max-w-none prose-headings:font-medium prose-headings:tracking-tight prose-a:text-primary'>
            <MDXRemote
              source={post.content}
              components={useMDXComponents({})}
              options={{
                mdxOptions: {
                  remarkPlugins: [remarkGfm],
                  rehypePlugins: [rehypeHighlight],
                },
              }}
            />
          </div>

          {post.tags && post.tags.length > 0 && (
            <footer className='mt-12 border-t border-gray-200 pt-8'>
              <h2 className='mb-3 text-xs font-medium uppercase tracking-[0.06em] text-gray-500'>
                Topics
              </h2>
              <div className='flex flex-wrap gap-2'>
                {post.tags.map((tag) => (
                  <span
                    key={tag}
                    className='inline-flex items-center rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-600'
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </footer>
          )}
        </article>
      </Frame>

      <RelatedArticles slug={slug} tags={post.tags} />
    </div>
  );
}
