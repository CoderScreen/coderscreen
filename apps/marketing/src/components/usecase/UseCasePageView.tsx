import { FaqSection } from '@/components/common/FaqSection';
import { LinkGrid, type LinkGridGroup } from '@/components/common/LinkGrid';
import { MarketingCTA } from '@/components/common/MarketingCTA';
import { PageHero } from '@/components/common/PageHero';
import { LandingPlatform } from '@/components/landing/LandingPlatform';
import { LandingPricing } from '@/components/landing/LandingPricing';
import { Frame, SectionHeader, sentence, TileGrid } from '@/components/landing/primitives';
import { personaData, type UseCaseData } from '@/lib/personaConfig';
import { roleData } from '@/lib/roleConfig';

const personaLinks = (exclude?: string) =>
  Object.values(personaData)
    .filter((persona) => persona.slug !== exclude)
    .map((persona) => ({
      href: `/for/${persona.slug}`,
      label: `CoderScreen for ${persona.displayName}`,
    }));

const roleLinks = (exclude?: string) =>
  Object.values(roleData)
    .filter((role) => role.slug !== exclude)
    .map((role) => ({ href: `/hire/${role.slug}`, label: `Hire ${role.displayName}` }));

export const UseCasePageView = ({ data }: { data: UseCaseData }) => {
  const groups: LinkGridGroup[] =
    data.type === 'persona'
      ? [
          { title: 'Explore by role.', links: roleLinks() },
          { title: 'Other teams', links: personaLinks(data.slug) },
        ]
      : [
          { title: 'Explore by team.', links: personaLinks() },
          { title: 'Hire other roles', links: roleLinks(data.slug) },
        ];

  return (
    <div className='min-h-screen bg-white'>
      <PageHero
        eyebrow={data.type === 'persona' ? `For ${data.displayName}` : `Hire ${data.displayName}`}
        title={data.hero.title}
        trail={data.hero.subtitle}
        description={data.hero.description}
        secondary={{ href: '#platform', label: 'See how it works' }}
      />

      <Frame>
        <SectionHeader eyebrow='Why CoderScreen' lead={sentence(data.valueProps.title)} />
        <TileGrid items={data.valueProps.items} />
        <div className='h-16' />
      </Frame>

      <LandingPlatform />

      <Frame>
        <SectionHeader eyebrow='Features' lead={sentence(data.features.title)} />
        <TileGrid items={data.features.items} columns={2} />
        <div className='h-16' />
      </Frame>

      <LandingPricing framed />
      <FaqSection items={data.faq} />
      <LinkGrid groups={groups} />
      <MarketingCTA />
    </div>
  );
};
