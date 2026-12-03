import { comparisonData } from '@/lib/comparisonConfig';
import { OG_CONTENT_TYPE, OG_SIZE, renderOgImage } from '@/lib/og';

export const alt = 'Coding interview platform comparison';
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const comparison = comparisonData[slug];
  return renderOgImage({
    eyebrow: 'Comparison',
    title: comparison
      ? `${comparison.toolA.displayName} vs ${comparison.toolB.displayName}.`
      : 'Platform comparison.',
    trail: 'Features, pricing and where CoderScreen fits.',
  });
}
