import { RiArrowRightLine } from '@remixicon/react';
import Link from 'next/link';
import { Frame, SectionHeader } from '@/components/landing/primitives';

export interface LinkGridGroup {
  title: string;
  links: { href: string; label: string; description?: string }[];
}

/** "Explore more" cross-links, as a bordered grid of link tiles per group. */
export const LinkGrid = ({
  eyebrow = 'Explore',
  groups,
}: {
  eyebrow?: string;
  groups: LinkGridGroup[];
}) => {
  const visible = groups.filter((group) => group.links.length > 0);
  if (visible.length === 0) return null;

  return (
    <Frame>
      {visible.map((group, index) => (
        <div key={group.title}>
          {index === 0 ? (
            <SectionHeader eyebrow={eyebrow} lead={group.title} />
          ) : (
            <h3 className='px-6 pb-6 pt-14 text-lg font-medium tracking-tight text-gray-950 md:px-10'>
              {group.title}
            </h3>
          )}
          <ul className='grid grid-cols-1 gap-px border-y border-gray-200 bg-gray-200 sm:grid-cols-2 lg:grid-cols-3'>
            {group.links.map((link) => (
              <li key={link.href} className='bg-white'>
                <Link
                  href={link.href}
                  className='group flex h-full items-start justify-between gap-4 px-6 py-6 transition-colors hover:bg-[#f6f7f9] md:px-8'
                >
                  <span>
                    <span className='block text-[15px] font-medium tracking-tight text-gray-950'>
                      {link.label}
                    </span>
                    {link.description && (
                      <span className='mt-1 block text-sm text-gray-500'>{link.description}</span>
                    )}
                  </span>
                  <RiArrowRightLine
                    className='mt-0.5 size-4 shrink-0 text-gray-400 transition-transform group-hover:translate-x-0.5 group-hover:text-gray-950'
                    aria-hidden='true'
                  />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <div className='h-16' />
    </Frame>
  );
};
