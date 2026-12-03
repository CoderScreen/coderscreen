import BashOriginal from 'devicons-react/icons/BashOriginal';
import COriginal from 'devicons-react/icons/COriginal';
import CplusplusOriginal from 'devicons-react/icons/CplusplusOriginal';
import GithubOriginal from 'devicons-react/icons/GithubOriginal';
import GoOriginal from 'devicons-react/icons/GoOriginal';
import JavaOriginal from 'devicons-react/icons/JavaOriginal';
import JavascriptOriginal from 'devicons-react/icons/JavascriptOriginal';
import PhpOriginal from 'devicons-react/icons/PhpOriginal';
import PythonOriginal from 'devicons-react/icons/PythonOriginal';
import ReactOriginal from 'devicons-react/icons/ReactOriginal';
import RubyOriginal from 'devicons-react/icons/RubyOriginal';
import RustOriginal from 'devicons-react/icons/RustOriginal';
import SvelteOriginal from 'devicons-react/icons/SvelteOriginal';
import TypescriptOriginal from 'devicons-react/icons/TypescriptOriginal';
import VuejsOriginal from 'devicons-react/icons/VuejsOriginal';
import type { ComponentType, ReactNode } from 'react';
import { Eyebrow, Frame, TwoToneHeading } from './primitives';

type Icon = ComponentType<{ size?: number | string; className?: string }>;

const WALL: { key: string; node: ReactNode }[] = [
  ...(
    [
      ['ts', TypescriptOriginal],
      ['py', PythonOriginal],
      ['go', GoOriginal],
      ['rust', RustOriginal],
      ['java', JavaOriginal],
      ['cpp', CplusplusOriginal],
      ['react', ReactOriginal],
      ['vue', VuejsOriginal],
      ['svelte', SvelteOriginal],
      ['js', JavascriptOriginal],
      ['ruby', RubyOriginal],
      ['php', PhpOriginal],
      ['c', COriginal],
      ['bash', BashOriginal],
    ] as [string, Icon][]
  ).map(([key, Logo]) => ({ key, node: <Logo size={34} /> })),
];

const icons = (list: [string, Icon][]) => list.map(([key, Logo]) => <Logo key={key} size={24} />);

const TILES: { title: string; description: string; logos: ReactNode }[] = [
  {
    title: 'Backend languages',
    description: 'Python, Go, Rust, Java, C, C++, Ruby, PHP and Bash, with real program output.',
    logos: icons([
      ['py', PythonOriginal],
      ['go', GoOriginal],
      ['rust', RustOriginal],
      ['java', JavaOriginal],
      ['cpp', CplusplusOriginal],
    ]),
  },
  {
    title: 'Autocomplete in every language',
    description: 'A real language server with hover docs and signature help, like their own IDE.',
    logos: icons([
      ['ts', TypescriptOriginal],
      ['js', JavascriptOriginal],
      ['py', PythonOriginal],
    ]),
  },
  {
    title: 'Frontend frameworks',
    description: 'React, Vue and Svelte projects render in a live preview as the candidate types.',
    logos: icons([
      ['react', ReactOriginal],
      ['vue', VuejsOriginal],
      ['svelte', SvelteOriginal],
    ]),
  },
  {
    title: 'GitHub',
    description: 'CoderScreen is open source. Read the code, open an issue or send a pull request.',
    logos: <GithubOriginal size={24} />,
  },
];

export const LandingIntegrations = () => (
  <Frame id='integrations'>
    <div className='bg-[#f6f7f9] px-6 pb-16 pt-20 text-center md:px-10 md:pt-24'>
      <Eyebrow className='mb-5'>Languages</Eyebrow>
      <TwoToneHeading
        lead='Works with the stack you hire for.'
        trail='Every language your team writes.'
        className='mx-auto max-w-2xl'
      />

      <ul className='mx-auto mt-14 flex max-w-sm flex-wrap justify-center gap-2.5 sm:grid sm:w-fit sm:max-w-none sm:grid-cols-7 sm:gap-3 md:gap-4'>
        {WALL.map((item) => (
          <li
            key={item.key}
            className='flex size-14 items-center justify-center rounded-2xl bg-white shadow-[0_0_0_1px_#0a0c100d,0_1px_0_#0a0c100f,0_8px_16px_-8px_#0a0c1033] md:size-16'
          >
            {item.node}
          </li>
        ))}
      </ul>
    </div>

    <ul className='grid grid-cols-1 gap-px border-t border-gray-200 bg-gray-200 sm:grid-cols-2 lg:grid-cols-4'>
      {TILES.map((tile) => (
        <li key={tile.title} className='bg-white px-6 py-8 md:px-8'>
          <div className='flex items-center gap-1.5'>{tile.logos}</div>
          <h3 className='mt-5 text-[15px] font-medium tracking-tight text-gray-950'>
            {tile.title}
          </h3>
          <p className='mt-1.5 text-sm leading-relaxed text-gray-500'>{tile.description}</p>
        </li>
      ))}
    </ul>
  </Frame>
);
