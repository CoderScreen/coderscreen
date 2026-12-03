'use client';

import Image from 'next/image';
import { type ReactNode, useEffect, useState } from 'react';
import { cx } from '@/lib/utils';
import {
  AiChatMini,
  EndedRoomVisual,
  HiddenTestsMini,
  InviteMini,
  NotesMini,
  OutputMini,
  PreviewMini,
  SubmissionsPanel,
} from './PlatformVisuals';
import { CARD_SHADOW, Eyebrow, Frame, PillLink, Surface, TwoToneHeading } from './primitives';

interface Stage {
  id: string;
  label: string;
  lead: string;
  trail: string;
  description: string;
  link?: { href: string; label: string };
  visual: ReactNode;
  bleed?: boolean;
  tiles?: { title: string; description: string; visual: ReactNode }[];
}

const STAGES: Stage[] = [
  {
    id: 'screen',
    label: 'Screen',
    lead: 'Send a real coding task.',
    trail: 'Get back a shortlist you can sort.',
    description:
      'Assessments run without you in the room. Candidates solve practical problems against your test cases, and every submission comes back with tests passed, time taken and a status.',
    link: { href: '/assessments', label: 'How assessments work' },
    visual: <SubmissionsPanel />,
    tiles: [
      {
        title: 'Hidden test cases',
        description: 'Candidates see a few tests. The hidden ones decide the score.',
        visual: <HiddenTestsMini />,
      },
      {
        title: 'Invite the whole batch',
        description: 'Paste a list of emails, set a start deadline and a time limit.',
        visual: <InviteMini />,
      },
    ],
  },
  {
    id: 'interview',
    label: 'Interview',
    lead: 'Pair on the problem in one editor.',
    trail: 'The code runs, so you can see if it works.',
    description:
      'You and the candidate share the same files and cursors. Run the code, read the output together, and watch how they think instead of how they screen-share.',
    link: { href: '/live-interviews', label: 'See live interviews' },
    bleed: true,
    visual: (
      <Image
        src='/features/editor.png'
        alt='A CoderScreen live interview with Python code on the left and program output on the right'
        width={3024}
        height={1624}
        className='h-auto w-full'
      />
    ),
    tiles: [
      {
        title: 'Output you both see',
        description: 'stdout and errors show up in the room as soon as the code runs.',
        visual: <OutputMini />,
      },
      {
        title: 'Live browser preview',
        description: 'React, Vue and Svelte apps render as the candidate types.',
        visual: <PreviewMini />,
      },
    ],
  },
  {
    id: 'review',
    label: 'Review',
    lead: 'When the call ends, the room stays.',
    trail: 'Read-only, with your notes still open.',
    description:
      'Ended interviews keep the final code, whiteboard and output where you left them. Finish your notes afterwards, and the summary page keeps them with the interview details for the debrief.',
    visual: <EndedRoomVisual />,
    tiles: [
      {
        title: 'Notes while you interview',
        description: 'A notes panel only interviewers can see.',
        visual: <NotesMini />,
      },
      {
        title: 'AI chat you can watch',
        description:
          'Candidates use AI like they do at work. You see every prompt and answer live.',
        visual: <AiChatMini />,
      },
    ],
  },
  {
    id: 'design',
    label: 'Design',
    lead: 'Whiteboard the architecture.',
    trail: 'Then build the part that matters.',
    description:
      'System design rounds get a whiteboard right next to the editor, so a diagram can turn into code in the same session.',
    bleed: true,
    visual: (
      <Image
        src='/features/whiteboard.png'
        alt='The CoderScreen whiteboard next to the editor, with a system diagram of a web app, API, Redis and a database replica'
        width={3024}
        height={1624}
        className='h-auto w-full'
      />
    ),
  },
];

export const LandingPlatform = () => {
  const [active, setActive] = useState(STAGES[0].id);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActive(entry.target.id.replace('platform-', ''));
        }
      },
      { rootMargin: '-35% 0px -60% 0px' }
    );
    for (const stage of STAGES) {
      const el = document.getElementById(`platform-${stage.id}`);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, []);

  return (
    <Frame id='platform'>
      <div className='flex flex-col justify-between gap-6 px-6 pb-14 pt-20 md:px-10 md:pt-24 lg:flex-row lg:items-end'>
        <div>
          <Eyebrow className='mb-5'>Platform</Eyebrow>
          <TwoToneHeading
            lead='Every stage of the interview.'
            trail='One editor, start to finish.'
          />
        </div>
        <p className='max-w-sm text-pretty text-gray-500 lg:pb-1.5'>
          Screen, interview, review and run system design rounds without switching tools or asking
          candidates to install anything.
        </p>
      </div>

      <div className='grid grid-cols-1 gap-10 px-6 pb-24 md:px-10 lg:grid-cols-[170px_1fr] lg:gap-12'>
        <nav className='hidden lg:block' aria-label='Platform stages'>
          <ol className='sticky top-28'>
            {STAGES.map((stage, index) => (
              <li key={stage.id}>
                <a
                  href={`#platform-${stage.id}`}
                  className={cx(
                    'flex items-center gap-3 border-l py-2 pl-4 text-sm transition-colors',
                    active === stage.id
                      ? 'border-gray-950 font-medium text-gray-950'
                      : 'border-gray-200 text-gray-500 hover:text-gray-800'
                  )}
                >
                  <span className='w-3 tabular-nums text-gray-400'>{index + 1}</span>
                  {stage.label}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div className='space-y-28'>
          {STAGES.map((stage) => (
            <article key={stage.id} id={`platform-${stage.id}`} className='scroll-mt-28'>
              <Eyebrow className='mb-4'>{stage.label}</Eyebrow>
              <div className='flex flex-col justify-between gap-5 md:flex-row md:items-end'>
                <div className='max-w-xl'>
                  <h3 className='text-balance text-2xl font-medium leading-tight tracking-[-0.025em] text-gray-950 md:text-[28px]'>
                    {stage.lead} <span className='text-gray-400'>{stage.trail}</span>
                  </h3>
                  <p className='mt-4 text-pretty leading-relaxed text-gray-500'>
                    {stage.description}
                  </p>
                </div>
                {stage.link && (
                  <PillLink href={stage.link.href} variant='outline' arrow className='shrink-0'>
                    {stage.link.label}
                  </PillLink>
                )}
              </div>

              <Surface
                className={cx('mt-8', stage.bleed ? 'px-4 pt-6 md:px-8 md:pt-8' : 'p-4 md:p-8')}
              >
                {stage.bleed ? (
                  <div
                    className={cx(
                      'max-h-[240px] overflow-hidden rounded-t-xl bg-white sm:max-h-[360px] md:max-h-[420px]',
                      CARD_SHADOW
                    )}
                  >
                    {stage.visual}
                  </div>
                ) : (
                  stage.visual
                )}
              </Surface>

              {stage.tiles && (
                <div className='mt-3 grid grid-cols-1 gap-3 md:grid-cols-2'>
                  {stage.tiles.map((tile) => (
                    <Surface key={tile.title} className='flex flex-col'>
                      <div className='flex h-52 items-center justify-center px-6'>
                        {tile.visual}
                      </div>
                      <div className='px-6 pb-6'>
                        <h4 className='text-[15px] font-medium tracking-tight text-gray-950'>
                          {tile.title}
                        </h4>
                        <p className='mt-1 text-sm text-gray-500'>{tile.description}</p>
                      </div>
                    </Surface>
                  ))}
                </div>
              )}
            </article>
          ))}
        </div>
      </div>
    </Frame>
  );
};
