import { LinkGrid } from '@/components/common/LinkGrid';
import { competitorData } from '@/lib/alternativeConfig';

export const AlternativeLinks = ({ exclude }: { exclude?: string }) => (
  <LinkGrid
    eyebrow='Alternatives'
    groups={[
      {
        title: 'Compare other tools.',
        links: Object.values(competitorData)
          .filter((competitor) => competitor.slug !== exclude)
          .map((competitor) => ({
            href: `/${competitor.slug}`,
            label: `${competitor.displayName} alternative`,
            description: `CoderScreen vs ${competitor.displayName}`,
          })),
      },
    ]}
  />
);
