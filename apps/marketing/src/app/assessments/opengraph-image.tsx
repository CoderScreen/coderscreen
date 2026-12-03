import { OG_CONTENT_TYPE, OG_SIZE, renderOgImage } from '@/lib/og';

export const alt = 'CoderScreen coding assessments';
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  return renderOgImage({
    eyebrow: 'Assessments',
    title: 'Screen smarter, not harder.',
    trail: 'Coding assessments that grade themselves.',
  });
}
