import dayjs from 'dayjs';
import { getBlogPost } from '@/lib/blog';
import { OG_CONTENT_TYPE, OG_SIZE, renderOgImage } from '@/lib/og';

export const alt = 'CoderScreen blog';
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = getBlogPost(slug);
  return renderOgImage({
    eyebrow: post ? `Blog · ${dayjs(post.date).format('MMMM D, YYYY')}` : 'Blog',
    title: post?.title ?? 'CoderScreen blog',
  });
}
