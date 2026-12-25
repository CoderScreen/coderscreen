import type { ExecOutput } from '@/query/realtime/execution.query';

/** What a code run printed. */
export const ExecOutputText = ({ result }: { result: ExecOutput }) => (
  <div className='h-full w-full bg-white overflow-auto'>
    <pre className='p-4 text-sm font-mono whitespace-pre-wrap break-words'>
      {result.stdout}
      {result.stderr && <span className='text-red-600'>{result.stderr}</span>}
    </pre>
  </div>
);
