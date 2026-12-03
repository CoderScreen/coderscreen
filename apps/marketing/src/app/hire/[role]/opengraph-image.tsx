import { OG_CONTENT_TYPE, OG_SIZE, renderOgImage } from '@/lib/og';
import { roleData } from '@/lib/roleConfig';

export const alt = 'Hire engineers with CoderScreen';
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default async function Image({ params }: { params: Promise<{ role: string }> }) {
  const { role } = await params;
  const data = roleData[role];
  return renderOgImage({
    eyebrow: data ? `Hire ${data.displayName}` : 'CoderScreen',
    title: data ? `${data.hero.title}.` : 'Hire engineers.',
    trail: data ? `${data.hero.subtitle}.` : undefined,
  });
}
