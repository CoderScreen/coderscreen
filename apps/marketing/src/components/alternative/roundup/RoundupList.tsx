import { Frame, SectionHeader } from '@/components/landing/primitives';
import type { RoundupPage } from '@/lib/roundupConfig';
import { toolsDatabase } from '@/lib/toolsDatabase';
import { ToolCard } from './ToolCard';

export const RoundupList = ({ roundup }: { roundup: RoundupPage }) => {
  const tools = roundup.toolSlugs.map((slug) => toolsDatabase[slug]).filter(Boolean);

  return (
    <Frame id='reviews'>
      <SectionHeader
        eyebrow='Reviews'
        lead={`The ${tools.length} best ${roundup.competitorName} alternatives in 2026.`}
        trail='Ranked, with honest pros and cons.'
      />
      <div className='space-y-4 px-6 pb-20 md:px-10'>
        {tools.map((tool, index) => (
          <ToolCard key={tool.slug} tool={tool} rank={index + 1} />
        ))}
      </div>
    </Frame>
  );
};
