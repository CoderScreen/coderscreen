import { competitorData } from '@/lib/alternativeConfig';
import { OG_CONTENT_TYPE, OG_SIZE, renderOgImage } from '@/lib/og';
import { roundupData } from '@/lib/roundupConfig';

export const alt = 'Coding interview platform alternatives';
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const roundup = roundupData[slug];
  const competitor = competitorData[slug];
  const name = roundup?.competitorName ?? competitor?.displayName ?? 'Interview tool';
  return renderOgImage({
    eyebrow: `${name} alternatives`,
    title: roundup ? `${roundup.hero.title}.` : `The open-source ${name} alternative.`,
    trail: 'Compared on pricing, features and candidate experience.',
  });
}
