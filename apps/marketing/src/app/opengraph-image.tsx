import { OG_CONTENT_TYPE, OG_SIZE, renderOgImage } from '@/lib/og';

export const alt = 'CoderScreen: coding interviews that don’t break';
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  return renderOgImage({
    eyebrow: 'Technical interview platform',
    title: 'Coding interviews that don’t break.',
    trail: 'Live interviews and take-homes for teams hiring engineers.',
  });
}
