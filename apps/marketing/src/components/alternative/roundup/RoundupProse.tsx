import { Frame, SectionHeader } from '@/components/landing/primitives';
import { cx } from '@/lib/utils';

export const RoundupProse = ({
  eyebrow,
  title,
  paragraphs,
  muted = false,
}: {
  eyebrow?: string;
  title: string;
  paragraphs: string[];
  muted?: boolean; // the methodology / transparency note
}) => (
  <Frame>
    <SectionHeader eyebrow={eyebrow} lead={title} />
    <div className='max-w-3xl space-y-4 px-6 pb-20 md:px-10'>
      {paragraphs.map((paragraph) => (
        <p
          key={paragraph.slice(0, 32)}
          className={cx(
            'text-pretty leading-relaxed text-gray-500',
            muted ? 'text-sm' : 'text-base'
          )}
        >
          {paragraph}
        </p>
      ))}
    </div>
  </Frame>
);
