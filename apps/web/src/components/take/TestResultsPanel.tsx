import { Button } from '@coderscreen/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@coderscreen/ui/dialog';
import { Tabs, TabsList, TabsTrigger } from '@coderscreen/ui/tabs';
import {
  RiArrowDownSLine,
  RiArrowGoBackLine,
  RiArrowRightSLine,
  RiCheckLine,
  RiCloseLine,
  RiHistoryLine,
  RiLoader4Line,
  RiPlayLine,
  RiSendPlaneLine,
} from '@remixicon/react';
import { type ReactNode, useEffect, useState } from 'react';
import { formatDatetime } from '@/lib/dateUtils';

export type TestCaseFailureReason = 'passed' | 'compile' | 'timeout' | 'crash' | 'wrong_output';

const FAILURE_LABEL: Record<Exclude<TestCaseFailureReason, 'passed'>, string> = {
  compile: 'Compile error',
  timeout: 'Timed out',
  crash: 'Runtime error',
  wrong_output: 'Wrong output',
};

export interface TestResult {
  testCaseId: string;
  label?: string;
  args?: unknown[];
  expectedReturn?: unknown;
  failureReason?: TestCaseFailureReason;
  actualOutput: string;
  consoleOutput: string;
  stderr: string;
  passed: boolean;
  executionTimeMs: number;
}

const RUN_SHORTCUT = /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘ Enter' : 'Ctrl+Enter';

interface TestCase {
  id: string;
  label?: string;
  args: unknown[];
  expectedReturn: unknown;
}

interface SubmissionHistoryItem {
  id: string;
  createdAt: string;
  code: string;
  score: number | null;
  maxScore: number | null;
}

interface TestResultsPanelProps {
  testCases: TestCase[];
  functionName: string;
  results: TestResult[] | null;
  isRunning: boolean;
  onRunTests: () => void;
  onSubmitCode: () => void;
  isSubmitting: boolean;
  history: SubmissionHistoryItem[];
  onRestoreCode: (code: string) => void;
}

export const TestResultsPanel = ({
  testCases,
  functionName,
  results,
  isRunning,
  onRunTests,
  onSubmitCode,
  isSubmitting,
  history,
  onRestoreCode,
}: TestResultsPanelProps) => {
  const [activeTab, setActiveTab] = useState<'testCases' | 'results' | 'history'>('testCases');

  const isBusy = isRunning || isSubmitting;

  // Show progress as soon as a run starts, then the results it produces.
  useEffect(() => {
    if (isBusy || results) setActiveTab('results');
  }, [isBusy, results]);

  const passed = results?.filter((r) => r.passed).length ?? 0;

  return (
    <div className='h-full flex flex-col'>
      {/* Tab bar with actions */}
      <div className='flex items-center justify-between border-b border-gray-200 px-3 py-2 gap-4'>
        <Tabs value={activeTab}>
          <TabsList variant='solid'>
            <TabsTrigger value='testCases' onClick={() => setActiveTab('testCases')}>
              Test Cases
            </TabsTrigger>
            <TabsTrigger value='results' onClick={() => setActiveTab('results')}>
              Results
              {results && (
                <span
                  className={`text-xs px-1.5 py-0.5 rounded-full font-semibold ml-1 ${
                    passed === results.length
                      ? 'bg-green-100 text-green-700'
                      : 'bg-red-100 text-red-700'
                  }`}
                >
                  {passed}/{results.length}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value='history' onClick={() => setActiveTab('history')}>
              History
              {history.length > 0 && (
                <span className='text-xs px-1.5 py-0.5 rounded-full font-semibold ml-1 bg-gray-200 text-gray-700'>
                  {history.length}
                </span>
              )}
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <div className='flex items-center gap-2'>
          <Button
            variant='secondary'
            icon={RiPlayLine}
            onClick={onRunTests}
            isLoading={isRunning}
            title={`Run the visible tests (${RUN_SHORTCUT})`}
          >
            Run
          </Button>
          {/* Scoped to this question on purpose. "Submit" alone reads as
              "finish the assessment", which it is not. */}
          <Button icon={RiSendPlaneLine} onClick={onSubmitCode} isLoading={isSubmitting}>
            Submit answer
          </Button>
        </div>
      </div>

      {/* Tab content */}
      <div className='flex-1 overflow-y-auto'>
        {activeTab === 'testCases' ? (
          <TestCasesContent testCases={testCases} functionName={functionName} />
        ) : activeTab === 'results' ? (
          <ResultsContent results={results} isRunning={isBusy} functionName={functionName} />
        ) : (
          <HistoryContent history={history} onRestoreCode={onRestoreCode} />
        )}
      </div>
    </div>
  );
};

const formatCall = (functionName: string, args: unknown[]): string => {
  const formatted = args.map((a) => JSON.stringify(a)).join(', ');
  return `${functionName}(${formatted})`;
};

const formatReturn = (value: unknown): string => {
  try {
    return JSON.stringify(value, null, 0);
  } catch {
    return String(value);
  }
};

const TestCasesContent = ({
  testCases,
  functionName,
}: {
  testCases: TestCase[];
  functionName: string;
}) => {
  const [selectedIndex, setSelectedIndex] = useState(0);

  if (testCases.length === 0) {
    return (
      <div className='h-full flex items-center justify-center'>
        <span className='text-sm text-gray-400'>No visible test cases</span>
      </div>
    );
  }

  const selected = testCases[selectedIndex];

  return (
    <div className='h-full flex flex-col'>
      <CasePills
        cases={testCases.map((tc) => ({ id: tc.id }))}
        selectedIndex={selectedIndex}
        onSelect={setSelectedIndex}
      />

      {/* Selected case rendered as function call → expected return */}
      <div className='flex-1 overflow-y-auto px-4 pb-4 space-y-4'>
        {selected && (
          <>
            {selected.label && <CaseName>{selected.label}</CaseName>}
            <ValueBlock title='Call'>{formatCall(functionName, selected.args)}</ValueBlock>
            <ValueBlock title='Expected return'>{formatReturn(selected.expectedReturn)}</ValueBlock>
          </>
        )}
      </div>
    </div>
  );
};

const CasePills = ({
  cases,
  selectedIndex,
  onSelect,
}: {
  cases: { id: string; passed?: boolean }[];
  selectedIndex: number;
  onSelect: (index: number) => void;
}) => (
  <div className='flex flex-wrap items-center gap-1 px-4 pt-3 pb-2'>
    {cases.map((c, i) => (
      <button
        type='button'
        key={c.id}
        aria-pressed={i === selectedIndex}
        className={`flex items-center gap-1 px-3 py-1 rounded text-sm font-medium transition-colors cursor-pointer ${
          i === selectedIndex ? 'bg-gray-200 text-gray-900' : 'text-gray-500 hover:text-gray-700'
        }`}
        onClick={() => onSelect(i)}
      >
        {c.passed === true && <RiCheckLine aria-label='Passed' className='size-4 text-green-600' />}
        {c.passed === false && <RiCloseLine aria-label='Failed' className='size-4 text-red-600' />}
        Case {i + 1}
      </button>
    ))}
  </div>
);

const CaseName = ({ children }: { children: ReactNode }) => (
  <p className='text-sm font-semibold text-gray-900'>{children}</p>
);

const ValueBlock = ({
  title,
  tone = 'neutral',
  children,
}: {
  title: string;
  tone?: 'neutral' | 'error';
  children: ReactNode;
}) => (
  <div>
    <p className='text-sm text-gray-500 mb-1.5'>{title}</p>
    <div
      data-ph-mask
      className={`rounded-lg px-4 py-3 font-mono text-sm whitespace-pre-wrap break-all ${
        tone === 'error' ? 'bg-red-50 text-red-700' : 'bg-gray-100 text-gray-900'
      }`}
    >
      {children}
    </div>
  </div>
);

const ResultsContent = ({
  results,
  isRunning,
  functionName,
}: {
  results: TestResult[] | null;
  isRunning: boolean;
  functionName: string;
}) => {
  const [selectedIndex, setSelectedIndex] = useState(0);

  // Open on the first failure, which is what the candidate needs to see next.
  useEffect(() => {
    setSelectedIndex(Math.max(0, results?.findIndex((r) => !r.passed) ?? 0));
  }, [results]);

  if (isRunning) {
    return (
      <div className='h-full flex items-center justify-center'>
        <div className='flex items-center gap-2 text-sm text-gray-500'>
          <RiLoader4Line className='size-4 animate-spin' />
          Running tests...
        </div>
      </div>
    );
  }

  if (!results) {
    return (
      <div className='h-full flex items-center justify-center'>
        <div className='flex items-center gap-2 text-sm text-gray-400'>
          <RiPlayLine className='size-4' />
          Press Run or {RUN_SHORTCUT} to test your code
        </div>
      </div>
    );
  }

  if (results.length === 0) {
    return (
      <div className='h-full flex items-center justify-center'>
        <span className='text-sm text-gray-400'>No visible test cases</span>
      </div>
    );
  }

  const passedCount = results.filter((r) => r.passed).length;
  const firstFailure = results.find((r) => !r.passed);
  const selected = results[selectedIndex] ?? results[0];

  return (
    <div className='h-full flex flex-col'>
      <div className='flex items-center gap-2 px-4 pt-3'>
        <span
          className={`flex items-center gap-1 font-semibold ${
            firstFailure ? 'text-red-600' : 'text-green-600'
          }`}
        >
          {firstFailure ? <RiCloseLine className='size-5' /> : <RiCheckLine className='size-5' />}
          {firstFailure ? failureLabel(firstFailure) : 'Passed'}
        </span>
        <span className='text-sm text-gray-500'>
          {passedCount} of {results.length} visible {results.length === 1 ? 'test' : 'tests'} passed
        </span>
      </div>

      <CasePills
        cases={results.map((r) => ({ id: r.testCaseId, passed: r.passed }))}
        selectedIndex={results.indexOf(selected)}
        onSelect={setSelectedIndex}
      />

      <div className='flex-1 overflow-y-auto px-4 pb-4 space-y-4'>
        <ResultDetail result={selected} functionName={functionName} />
      </div>
    </div>
  );
};

const failureLabel = (result: TestResult) =>
  FAILURE_LABEL[
    result.failureReason && result.failureReason !== 'passed'
      ? result.failureReason
      : 'wrong_output'
  ];

const ResultDetail = ({ result, functionName }: { result: TestResult; functionName: string }) => {
  // Without a return value, the error is the answer to "what happened?".
  const returned = result.passed || result.failureReason === 'wrong_output';

  return (
    <>
      {result.label && <CaseName>{result.label}</CaseName>}
      {!returned && (
        <ValueBlock title={failureLabel(result)} tone='error'>
          {result.stderr ||
            (result.failureReason === 'timeout'
              ? "Your code didn't finish within the time limit."
              : 'Your code stopped without an error message.')}
        </ValueBlock>
      )}
      {returned && (
        <ValueBlock title='Your return' tone={result.passed ? 'neutral' : 'error'}>
          {result.actualOutput || '(nothing)'}
        </ValueBlock>
      )}
      {result.expectedReturn !== undefined && (
        <ValueBlock title='Expected return'>{formatReturn(result.expectedReturn)}</ValueBlock>
      )}
      {result.args !== undefined && (
        <ValueBlock title='Call'>{formatCall(functionName, result.args)}</ValueBlock>
      )}
      {result.consoleOutput && (
        <ValueBlock title='Console output'>{result.consoleOutput}</ValueBlock>
      )}
      {returned && result.stderr && <ValueBlock title='Stderr'>{result.stderr}</ValueBlock>}
    </>
  );
};

const formatRelativeTime = (dateStr: string) => {
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);

  if (diffMins < 1) return 'just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  return date.toLocaleDateString();
};

const HistoryContent = ({
  history,
  onRestoreCode,
}: {
  history: SubmissionHistoryItem[];
  onRestoreCode: (code: string) => void;
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [pendingRestore, setPendingRestore] = useState<SubmissionHistoryItem | null>(null);

  if (history.length === 0) {
    return (
      <div className='h-full flex items-center justify-center'>
        <div className='flex flex-col items-center gap-2 text-gray-400'>
          <RiHistoryLine className='size-8' />
          <span className='text-sm'>No submissions yet</span>
          <span className='text-xs'>Submit your code to see history</span>
        </div>
      </div>
    );
  }

  return (
    <div className='h-full flex flex-col'>
      <div className='flex-1 overflow-y-auto'>
        {history.map((submission, index) => {
          const isExpanded = expandedId === submission.id;
          const score = submission.score ?? 0;
          const maxScore = submission.maxScore ?? 0;
          const isPerfect = score === maxScore && maxScore > 0;

          return (
            <div key={submission.id} className='border-b border-gray-100'>
              <button
                type='button'
                className='w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 cursor-pointer transition-colors'
                onClick={() => setExpandedId(isExpanded ? null : submission.id)}
              >
                <span className='font-mono text-sm text-gray-500 w-6'>
                  #{history.length - index}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                    isPerfect
                      ? 'bg-green-100 text-green-700'
                      : score > 0
                        ? 'bg-amber-100 text-amber-700'
                        : 'bg-red-100 text-red-700'
                  }`}
                >
                  {score}/{maxScore}
                </span>
                <span className='flex-1 text-left text-sm text-gray-500'>
                  {formatRelativeTime(submission.createdAt)}
                </span>
                {isExpanded ? (
                  <RiArrowDownSLine className='size-4 text-gray-400' />
                ) : (
                  <RiArrowRightSLine className='size-4 text-gray-400' />
                )}
              </button>

              {isExpanded && (
                <div className='px-4 pb-4 pt-1'>
                  <Button variant='secondary' onClick={() => setPendingRestore(submission)}>
                    <RiArrowGoBackLine className='size-4 mr-1.5' />
                    Restore this code
                  </Button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <Dialog open={!!pendingRestore} onOpenChange={(open) => !open && setPendingRestore(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Restore this code?</DialogTitle>
          </DialogHeader>
          <DialogDescription>
            This will overwrite your current code in the editor with the submission from{' '}
            <span className='font-medium text-stone-900'>
              {pendingRestore ? formatDatetime(pendingRestore.createdAt) : ''}
            </span>
            . Your current code will be lost unless you've already submitted it.
          </DialogDescription>
          <DialogFooter>
            <Button variant='secondary' onClick={() => setPendingRestore(null)} icon={RiCloseLine}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                if (pendingRestore) {
                  onRestoreCode(pendingRestore.code);
                  setPendingRestore(null);
                }
              }}
              icon={RiArrowGoBackLine}
            >
              Restore
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
