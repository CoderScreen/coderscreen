import { OG_CONTENT_TYPE, OG_SIZE, renderOgImage } from '@/lib/og';
import { personaData } from '@/lib/personaConfig';

export const alt = 'CoderScreen for your team';
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default async function Image({ params }: { params: Promise<{ persona: string }> }) {
  const { persona } = await params;
  const data = personaData[persona];
  return renderOgImage({
    eyebrow: data ? `For ${data.displayName}` : 'CoderScreen',
    title: data ? `${data.hero.title}.` : 'Technical hiring.',
    trail: data ? `${data.hero.subtitle}.` : undefined,
  });
}
