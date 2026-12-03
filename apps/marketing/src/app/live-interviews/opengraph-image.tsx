import { OG_CONTENT_TYPE, OG_SIZE, renderOgImage } from '@/lib/og';

export const alt = 'CoderScreen live coding interviews';
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  return renderOgImage({
    eyebrow: 'Live interviews',
    title: 'Interview like you pair program.',
    trail: 'Live coding interviews in a shared editor.',
  });
}
