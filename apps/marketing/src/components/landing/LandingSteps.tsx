import { RiCheckLine, RiFileCopyLine, RiLink } from '@remixicon/react';
import { cx } from '@/lib/utils';
import { CARD_SHADOW, Eyebrow, Frame, TwoToneHeading } from './primitives';

const PickQuestion = () => (
  <div className={cx('w-full max-w-[280px] rounded-xl bg-white p-1.5', CARD_SHADOW)}>
    {[
      { name: 'Merge intervals', tag: 'Python', picked: true },
      { name: 'Build a todo app', tag: 'React', picked: false },
      { name: 'Design a URL shortener', tag: 'Whiteboard', picked: false },
    ].map((q) => (
      <div
        key={q.name}
        className={cx(
          'flex items-center justify-between rounded-lg px-3 py-2.5 text-xs',
          q.picked && 'bg-primary/5 ring-1 ring-inset ring-primary/30'
        )}
      >
        <span className='flex items-center gap-2 font-medium text-gray-800'>
          <span
            className={cx(
              'flex size-3.5 items-center justify-center rounded-full ring-1',
              q.picked ? 'bg-primary text-white ring-primary' : 'ring-gray-300'
            )}
          >
            {q.picked && <RiCheckLine className='size-2.5' aria-hidden='true' />}
          </span>
          {q.name}
        </span>
        <span className='text-[10px] text-gray-400'>{q.tag}</span>
      </div>
    ))}
  </div>
);

const SendLink = () => (
  <div className={cx('w-full max-w-[280px] rounded-xl bg-white p-3.5', CARD_SHADOW)}>
    <p className='text-[11px] font-medium text-gray-500'>Invite link</p>
    <div className='mt-2 flex items-center gap-2 rounded-lg bg-gray-50 px-2.5 py-2 ring-1 ring-gray-200'>
      <RiLink className='size-3.5 shrink-0 text-gray-400' aria-hidden='true' />
      <span className='truncate text-[11px] text-gray-700'>app.coderscreen.com/room/k3f9</span>
      <RiFileCopyLine className='ml-auto size-3.5 shrink-0 text-gray-400' aria-hidden='true' />
    </div>
    <p className='mt-2.5 flex items-center gap-1.5 text-[11px] text-emerald-600'>
      <RiCheckLine className='size-3.5' aria-hidden='true' />
      Copied. Nothing for the candidate to install.
    </p>
  </div>
);

const Decide = () => (
  <div className={cx('w-full max-w-[280px] rounded-xl bg-white p-3.5', CARD_SHADOW)}>
    <div className='flex items-center justify-between'>
      <p className='text-xs font-semibold text-gray-900'>Maya Chen</p>
      <span className='rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700'>
        Reviewed
      </span>
    </div>
    <div className='mt-3 grid grid-cols-3 gap-2 text-[11px]'>
      {[
        ['Score', '92'],
        ['Tests', '12/12'],
        ['Time taken', '41m'],
      ].map(([label, value]) => (
        <div key={label}>
          <p className='text-gray-400'>{label}</p>
          <p className='font-medium tabular-nums text-gray-900'>{value}</p>
        </div>
      ))}
    </div>
    <p className='mt-3 rounded-md bg-gray-50 px-2 py-1.5 text-[11px] text-gray-600'>
      Strong on edge cases. Ask about caching in the next round.
    </p>
  </div>
);

const STEPS = [
  {
    title: 'Pick a question',
    description:
      'Start from a template or write your own with starter code, test cases and images.',
    visual: <PickQuestion />,
  },
  {
    title: 'Send the link',
    description:
      'Candidates open it in a browser and start coding. No downloads, no accounts, no setup call.',
    visual: <SendLink />,
  },
  {
    title: 'Review and decide',
    description:
      'Each submission shows the score, tests passed and time taken. Add notes only your team sees, then mark it reviewed or rejected.',
    visual: <Decide />,
  },
];

export const LandingSteps = () => (
  <Frame id='how-it-works'>
    <div className='px-6 pb-14 pt-20 md:px-10 md:pt-24'>
      <Eyebrow className='mb-5'>How it works</Eyebrow>
      <TwoToneHeading
        lead='Your first interview in minutes.'
        trail='Pick a question, send a link, decide.'
        className='max-w-3xl'
      />
    </div>

    <ol className='grid grid-cols-1 gap-4 px-6 pb-24 md:grid-cols-3 md:px-10'>
      {STEPS.map((step, index) => (
        <li
          key={step.title}
          className='flex flex-col overflow-hidden rounded-2xl bg-white ring-1 ring-gray-200'
        >
          <div className='flex h-60 items-center justify-center bg-[#f4f5f7] px-6'>
            {step.visual}
          </div>
          <div className='p-6'>
            <h3 className='text-[15px] font-medium tracking-tight text-gray-950'>
              <span className='mr-2 tabular-nums text-gray-400'>{index + 1}.</span>
              {step.title}
            </h3>
            <p className='mt-2 text-sm leading-relaxed text-gray-500'>{step.description}</p>
          </div>
        </li>
      ))}
    </ol>
  </Frame>
);
