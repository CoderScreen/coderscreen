import {
  RiCheckLine,
  RiEyeOffLine,
  RiLockLine,
  RiPlayFill,
  RiRefreshLine,
  RiStopLine,
} from '@remixicon/react';
import Image from 'next/image';
import { cx } from '@/lib/utils';
import { CARD_SHADOW } from './primitives';

const MiniCard = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <div className={cx('w-full max-w-[300px] rounded-xl bg-white p-3.5', CARD_SHADOW, className)}>
    {children}
  </div>
);

export const HiddenTestsMini = () => (
  <MiniCard className='p-0'>
    <p className='border-b border-gray-100 px-3.5 py-2 text-[11px] font-medium text-gray-500'>
      Test cases
    </p>
    <ul className='space-y-1.5 px-3.5 py-2.5 text-xs'>
      {['Two numbers at the start', 'Answer at the end', 'Negative numbers'].map((name) => (
        <li key={name} className='flex items-center gap-2 text-gray-700'>
          <RiCheckLine className='size-3.5 text-emerald-500' aria-hidden='true' />
          {name}
        </li>
      ))}
    </ul>
    <p className='flex items-center gap-1.5 border-t border-gray-100 px-3.5 py-2 text-[11px] text-gray-500'>
      <RiEyeOffLine className='size-3.5' aria-hidden='true' />
      Plus 8 hidden tests that candidates don’t see
    </p>
  </MiniCard>
);

export const InviteMini = () => (
  <MiniCard>
    <p className='text-[11px] font-medium text-gray-500'>Invite candidates</p>
    <div className='mt-2 flex flex-wrap gap-1 rounded-lg p-1.5 ring-1 ring-gray-200'>
      {['maya@hey.com', 'jonas@fastmail.de'].map((email) => (
        <span key={email} className='rounded bg-gray-100 px-1.5 py-0.5 text-[10px] text-gray-700'>
          {email}
        </span>
      ))}
      <span className='px-1 py-0.5 text-[10px] text-gray-400'>+ 12 more</span>
    </div>
    <div className='mt-2.5 grid grid-cols-2 gap-2 text-[10px]'>
      {[
        ['Must start', 'Within 7 days'],
        ['Time limit', '60 minutes'],
      ].map(([label, value]) => (
        <div key={label}>
          <p className='text-gray-400'>{label}</p>
          <p className='mt-0.5 rounded-md px-2 py-1 font-medium text-gray-800 ring-1 ring-gray-200'>
            {value}
          </p>
        </div>
      ))}
    </div>
  </MiniCard>
);

export const OutputMini = () => (
  <MiniCard className='p-0'>
    <div className='flex items-center justify-between border-b border-gray-100 px-3.5 py-2'>
      <span className='text-[11px] font-medium text-gray-900'>Program Output</span>
      <span className='flex items-center gap-1 rounded-md bg-primary px-2 py-0.5 text-[10px] font-medium text-white'>
        <RiPlayFill className='size-2.5' aria-hidden='true' />
        Run code
      </span>
    </div>
    <pre className='px-3.5 py-3 font-mono text-[11px] leading-5 text-gray-800'>
      {'[0, 1]\n[1, 2]\n'}
      <span className='text-red-600'>IndexError: list index out of range</span>
    </pre>
  </MiniCard>
);

export const PreviewMini = () => (
  <MiniCard className='p-0'>
    <div className='flex items-center justify-between border-b border-gray-200 bg-gray-50 px-3 py-1.5'>
      <span className='text-[11px] font-medium text-gray-900'>Preview</span>
      <span className='flex gap-1.5 text-gray-400'>
        <RiRefreshLine className='size-3.5' aria-hidden='true' />
        <RiStopLine className='size-3.5' aria-hidden='true' />
      </span>
    </div>
    <div className='px-4 py-3.5'>
      <p className='text-sm font-semibold text-gray-900'>Todos</p>
      <div className='mt-2 flex gap-1.5'>
        <span className='flex-1 rounded-md px-2 py-1 text-[11px] text-gray-400 ring-1 ring-gray-200'>
          Add a todo
        </span>
        <span className='rounded-md bg-gray-900 px-2 py-1 text-[11px] font-medium text-white'>
          Add
        </span>
      </div>
      <ul className='mt-2.5 space-y-1.5 text-[11px] text-gray-700'>
        <li className='flex items-center gap-2'>
          <span className='flex size-3 items-center justify-center rounded-sm bg-primary text-white'>
            <RiCheckLine className='size-2.5' aria-hidden='true' />
          </span>
          <span className='text-gray-400 line-through'>Debounce the search box</span>
        </li>
        <li className='flex items-center gap-2'>
          <span className='size-3 rounded-sm ring-1 ring-gray-300' />
          Persist todos to localStorage
        </li>
      </ul>
    </div>
  </MiniCard>
);

export const NotesMini = () => (
  <MiniCard>
    <p className='text-[11px] font-medium text-gray-500'>Interviewer notes</p>
    <ul className='mt-2 space-y-1.5 text-xs text-gray-700'>
      <li className='flex gap-1.5'>
        <span className='text-gray-300'>•</span>Asked about input size before coding
      </li>
      <li className='flex gap-1.5'>
        <span className='text-gray-300'>•</span>Found the O(n) approach on their own
      </li>
      <li className='flex gap-1.5'>
        <span className='text-gray-300'>•</span>
        <span>
          Missed the empty array case <span className='text-gray-400'>(fixed after a hint)</span>
        </span>
      </li>
    </ul>
  </MiniCard>
);

export const AiChatMini = () => (
  <MiniCard className='space-y-2'>
    <p className='ml-auto w-fit max-w-[85%] rounded-lg bg-gray-100 px-2.5 py-1.5 text-xs text-gray-700'>
      Is a Map faster than an object here?
    </p>
    <p className='w-fit max-w-[90%] rounded-lg bg-primary/10 px-2.5 py-1.5 text-xs text-gray-800'>
      For frequent inserts and lookups by key, usually yes. It also keeps insertion order.
    </p>
  </MiniCard>
);

export const EndedRoomVisual = () => (
  <div className={cx('w-full overflow-hidden rounded-xl bg-white', CARD_SHADOW)}>
    <div className='flex items-center justify-between border-b border-gray-100 px-4 py-2.5'>
      <p className='text-[13px] font-semibold text-gray-900'>Senior Frontend Interview</p>
      <span className='text-[11px] text-gray-400'>TypeScript · ended 4:52 PM</span>
    </div>
    <div className='flex items-center justify-center gap-1.5 border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-[11px] font-medium text-amber-800'>
      <RiLockLine className='size-3.5' aria-hidden='true' />
      Interview ended. This room is now read-only, except for your notes.
    </div>
    <div className='grid grid-cols-1 sm:grid-cols-[1.25fr_1fr] sm:divide-x sm:divide-gray-100'>
      <div className='p-4 font-mono text-[11px] leading-5 text-gray-700'>
        <p>
          <span className='text-blue-600'>export function</span>{' '}
          <span className='text-amber-600'>useDebounce</span>
          {'<T>(value: T, ms = 300) {'}
        </p>
        <p className='pl-4'>
          <span className='text-blue-600'>const</span> [v, setV] = useState(value);
        </p>
        <p className='pl-4'>useEffect(() =&gt; {'{'}</p>
        <p className='pl-8'>
          <span className='text-blue-600'>const</span> id = setTimeout(() =&gt; setV(value), ms);
        </p>
        <p className='pl-8'>
          <span className='text-blue-600'>return</span> () =&gt; clearTimeout(id);
        </p>
        <p className='pl-4'>{'}, [value, ms]);'}</p>
        <p className='pl-4'>
          <span className='text-blue-600'>return</span> v;
        </p>
        <p>{'}'}</p>
      </div>
      <div className='border-t border-gray-100 sm:border-t-0'>
        <div className='flex gap-3 border-b border-gray-100 px-4 py-2 text-[11px]'>
          <span className='text-gray-400'>Program Output</span>
          <span className='text-gray-400'>Whiteboard</span>
          <span className='font-medium text-gray-900'>Notes</span>
        </div>
        <div className='p-4 text-xs leading-relaxed text-gray-700'>
          <p>Clean hook. Remembered the cleanup on the second pass.</p>
          <p className='mt-2'>
            Talked through stale closures without prompting. Strong yes for the platform team.
            <span className='ml-0.5 inline-block h-3.5 w-px translate-y-0.5 bg-gray-900' />
          </p>
        </div>
      </div>
    </div>
  </div>
);

const SUBMISSIONS = [
  {
    name: 'Maya Chen',
    initials: 'MC',
    tone: 'bg-violet-100 text-violet-700',
    tests: 12,
    time: '41m',
    status: 'passed',
  },
  {
    name: 'Jonas Weber',
    initials: 'JW',
    tone: 'bg-amber-100 text-amber-700',
    tests: 9,
    time: '58m',
    status: 'review',
  },
  {
    name: 'Priya Raman',
    initials: 'PR',
    tone: 'bg-emerald-100 text-emerald-700',
    tests: 12,
    time: '36m',
    status: 'passed',
  },
  {
    name: 'Diego Alvarez',
    initials: 'DA',
    tone: 'bg-sky-100 text-sky-700',
    tests: 6,
    time: '60m',
    status: 'failed',
  },
  {
    name: 'Sam Okafor',
    initials: 'SO',
    tone: 'bg-rose-100 text-rose-700',
    tests: 11,
    time: '47m',
    status: 'review',
  },
] as const;

const STATUS = {
  passed: { label: 'Passed', className: 'bg-emerald-50 text-emerald-700' },
  review: { label: 'Needs review', className: 'bg-amber-50 text-amber-700' },
  failed: { label: 'Below bar', className: 'bg-gray-100 text-gray-500' },
};

export const SubmissionsPanel = () => (
  <div className={cx('@container w-full overflow-hidden rounded-xl bg-white', CARD_SHADOW)}>
    <div className='flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-4 py-3'>
      <div>
        <p className='text-[13px] font-semibold text-gray-900'>Backend take-home</p>
        <p className='text-[11px] text-gray-400'>24 invited · 18 submitted</p>
      </div>
      <div className='flex gap-1 rounded-lg bg-gray-100 p-0.5 text-[11px] font-medium'>
        <span className='rounded-md bg-white px-2 py-1 text-gray-900 shadow-sm'>All 18</span>
        <span className='px-2 py-1 text-gray-500'>Needs review 3</span>
        <span className='hidden px-2 py-1 text-gray-500 @md:inline'>Passed 11</span>
      </div>
    </div>
    <div className='grid grid-cols-[1fr_auto] gap-x-4 border-b border-gray-100 px-4 py-2 text-[10px] font-medium uppercase tracking-wider text-gray-400 @md:grid-cols-[1fr_110px_48px_96px] @2xl:grid-cols-[1fr_150px_48px_96px]'>
      <span>Candidate</span>
      <span className='hidden @md:block'>Tests</span>
      <span className='hidden @md:block'>Time</span>
      <span>Status</span>
    </div>
    {SUBMISSIONS.map((row) => (
      <div
        key={row.name}
        className='grid grid-cols-[1fr_auto] items-center gap-x-4 border-b border-gray-50 px-4 py-2.5 text-xs last:border-0 @md:grid-cols-[1fr_110px_48px_96px] @2xl:grid-cols-[1fr_150px_48px_96px]'
      >
        <span className='flex items-center gap-2.5'>
          <span
            className={cx(
              'flex size-6 items-center justify-center rounded-full text-[10px] font-semibold',
              row.tone
            )}
          >
            {row.initials}
          </span>
          <span className='font-medium text-gray-900'>{row.name}</span>
        </span>
        <span className='hidden items-center gap-2 @md:flex'>
          <span className='h-1.5 flex-1 overflow-hidden rounded-full bg-gray-100'>
            <span
              className={cx(
                'block h-full rounded-full',
                row.tests === 12
                  ? 'bg-emerald-500'
                  : row.tests >= 9
                    ? 'bg-amber-400'
                    : 'bg-gray-300'
              )}
              style={{ width: `${(row.tests / 12) * 100}%` }}
            />
          </span>
          <span className='w-9 text-right tabular-nums text-gray-500'>{row.tests}/12</span>
        </span>
        <span className='hidden tabular-nums text-gray-500 @md:block'>{row.time}</span>
        <span
          className={cx(
            'w-fit rounded-full px-2 py-0.5 text-[10px] font-medium',
            STATUS[row.status].className
          )}
        >
          {STATUS[row.status].label}
        </span>
      </div>
    ))}
  </div>
);

/** A real product screenshot in the same card treatment as the mockups. */
export const Screenshot = ({ src, alt }: { src: string; alt: string }) => (
  <div className={cx('w-full overflow-hidden rounded-xl bg-white', CARD_SHADOW)}>
    <Image src={src} alt={alt} width={3024} height={1624} className='h-auto w-full' />
  </div>
);

const LIBRARY = [
  { name: 'LRU cache', type: 'Code', taken: 42, avg: 71 },
  { name: 'Rate limiter design', type: 'Written', taken: 18, avg: 64 },
  { name: 'Merge intervals', type: 'Code', taken: 57, avg: 82 },
  { name: 'Debounce a search box', type: 'React', taken: 23, avg: 58 },
];

export const QuestionLibraryPanel = () => (
  <div className={cx('w-full overflow-hidden rounded-xl bg-white', CARD_SHADOW)}>
    <div className='flex items-center justify-between border-b border-gray-100 px-4 py-3'>
      <p className='text-[13px] font-semibold text-gray-900'>Question library</p>
      <span className='rounded-md px-2 py-1 text-[11px] text-gray-400 ring-1 ring-gray-200'>
        Search your questions
      </span>
    </div>
    <div className='grid grid-cols-[1fr_auto] gap-x-4 border-b border-gray-100 px-4 py-2 text-[10px] font-medium uppercase tracking-wider text-gray-400 sm:grid-cols-[1fr_80px_96px_80px]'>
      <span>Question</span>
      <span className='hidden sm:block'>Type</span>
      <span className='hidden sm:block'>Times taken</span>
      <span>Avg score</span>
    </div>
    {LIBRARY.map((row) => (
      <div
        key={row.name}
        className='grid grid-cols-[1fr_auto] items-center gap-x-4 border-b border-gray-50 px-4 py-2.5 text-xs last:border-0 sm:grid-cols-[1fr_80px_96px_80px]'
      >
        <span className='font-medium text-gray-900'>{row.name}</span>
        <span className='hidden text-gray-500 sm:block'>{row.type}</span>
        <span className='hidden tabular-nums text-gray-500 sm:block'>{row.taken}</span>
        <span className='tabular-nums text-gray-700'>{row.avg}%</span>
      </div>
    ))}
  </div>
);
