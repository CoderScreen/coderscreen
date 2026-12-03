import { OG_CONTENT_TYPE, OG_SIZE, renderOgImage } from '@/lib/og';

export const alt = 'The CoderScreen blog';
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  return renderOgImage({
    eyebrow: 'Blog',
    title: 'How we build CoderScreen.',
    trail: 'And what we are learning about hiring.',
  });
}
