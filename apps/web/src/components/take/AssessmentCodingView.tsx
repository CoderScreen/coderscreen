import type { Parameter, TypeString } from '@coderscreen/common/types';
import { Textarea } from '@coderscreen/ui/textarea';
import { RiCheckLine, RiUserLine } from '@remixicon/react';
import { useCallback, useState } from 'react';
import { Panel, PanelGroup, PanelResizeHandle } from 'react-resizable-panels';
import { useTakeAssessment } from '@/contexts/TakeAssessmentContext';
import {
  useRunTests,
  useSubmissionHistory,
  useSubmitCode,
} from '@/query/candidateAssessment.query';
import { AssessmentHeader } from './AssessmentHeader';
import { CodeEditorPanel } from './CodeEditorPanel';
import { QuestionPanel } from './QuestionPanel';
import { TestResultsPanel } from './TestResultsPanel';

type TestCaseFailureReason = 'passed' | 'compile' | 'timeout' | 'crash' | 'wrong_output';

interface TestResult {
  testCaseId: string;
  label?: string;
  args?: unknown[];
  expectedReturn?: unknown;
  failureReason?: TestCaseFailureReason;
  actualOutput: string;
  stderr: string;
  passed: boolean;
  executionTimeMs: number;
}

interface AssessmentCodingViewProps {
  question: {
    id: string;
    title: string;
    description: Record<string, unknown>;
    functionName: string;
    parameters: Parameter[];
    returnType: TypeString;
    kind?: 'code' | 'written';
    gradedBy?: 'tests' | 'hand';
    testCases?: {
      id: string;
      label?: string;
      args: unknown[];
      expectedReturn: unknown;
    }[];
    [key: string]: unknown;
  };
}

export const AssessmentCodingView = ({ question }: AssessmentCodingViewProps) => {
  const { assessment, submission, getCode, setCode, subId, token, isSaving, organizationName } =
    useTakeAssessment();
  const { runTests, isRunning } = useRunTests(subId, token);
  const { submitCode, isSubmitting } = useSubmitCode(subId, token);
  const { history } = useSubmissionHistory(subId, token, question.id);
  const [testResults, setTestResults] = useState<TestResult[] | null>(null);

  const questions = assessment?.questions ?? [];
  const questionIndex = questions.findIndex((q) => q.id === question.id);

  const handleRunTests = useCallback(async () => {
    const code = getCode(question.id);
    try {
      const result = await runTests({
        questionId: question.id as `aq_${string}`,
        code,
      });

      const testCases = question.testCases ?? [];
      const results = (result.results ?? []).map((r: any) => {
        const tc = testCases.find((t) => t.id === r.testCaseId);
        return {
          ...r,
          label: tc?.label,
          args: tc?.args,
          expectedReturn: tc?.expectedReturn,
        };
      });

      setTestResults(results);
    } catch {
      // The mutation already toasts the reason (for example, the attempt ended).
    }
  }, [question, getCode, runTests]);

  const handleSubmitCode = useCallback(async () => {
    const code = getCode(question.id);
    let result: {
      visibleResults?: Array<{
        testCaseId: string;
        actualOutput: string;
        stderr: string;
        passed: boolean;
        failureReason?: TestCaseFailureReason;
        executionTimeMs: number;
      }>;
    };
    try {
      result = (await submitCode({
        questionId: question.id as `aq_${string}`,
        code,
      })) as typeof result;
    } catch {
      // The mutation already toasts the reason (for example, the attempt ended).
      return;
    }

    // Show visible test results after submission
    const testCases = question.testCases ?? [];
    const results = (result.visibleResults ?? []).map((r) => {
      const tc = testCases.find((t) => t.id === r.testCaseId);
      return {
        ...r,
        label: tc?.label,
        args: tc?.args,
        expectedReturn: tc?.expectedReturn,
      };
    });

    setTestResults(results);
  }, [question, getCode, submitCode]);

  const handleRestoreCode = useCallback(
    (code: string) => {
      setCode(question.id, code);
    },
    [question.id, setCode]
  );

  const testCases = question.testCases ?? [];

  // Tests call the function by name, so a candidate who starts blank needs to
  // know its signature.
  const starter = (question.resolvedStarterCode as Record<string, string> | undefined)?.[
    submission?.selectedLanguage ?? ''
  ];
  const signatureHint =
    question.gradedBy !== 'hand' && question.functionName && starter === ''
      ? `${question.functionName}(${question.parameters.map((p) => `${p.name}: ${p.type}`).join(', ')}) -> ${question.returnType}`
      : undefined;

  return (
    <div className='h-screen flex flex-col bg-gray-100'>
      <AssessmentHeader mode='coding' gradedByHand={question.gradedBy === 'hand'} />

      <div className='flex-1 min-h-0 p-2'>
        <PanelGroup direction='horizontal'>
          {/* Left: Question */}
          <Panel defaultSize={40} minSize={20}>
            <div className='h-full bg-white rounded-lg overflow-hidden border border-gray-200'>
              <QuestionPanel
                question={question}
                questionIndex={questionIndex}
                signatureHint={signatureHint}
              />
            </div>
          </Panel>

          <PanelResizeHandle className='w-2 cursor-col-resize' />

          {/* Right: the answer. Written answers get a text box; code that the
              team grades by hand gets the editor with nothing to run. */}
          <Panel defaultSize={60} minSize={30}>
            {question.kind === 'written' ? (
              <div className='h-full flex flex-col bg-white rounded-lg overflow-hidden border border-gray-200'>
                <Textarea
                  aria-label='Your answer'
                  placeholder='Write your answer here.'
                  className='flex-1 resize-none border-none rounded-none shadow-none focus:ring-0 p-4'
                  value={getCode(question.id)}
                  onChange={(e) => setCode(question.id, e.target.value)}
                />
                <HandGradedNote isSaving={isSaving} reviewer={organizationName} />
              </div>
            ) : question.gradedBy === 'hand' ? (
              <div className='h-full flex flex-col bg-white rounded-lg overflow-hidden border border-gray-200'>
                <div className='flex-1 min-h-0'>
                  <CodeEditorPanel question={question} />
                </div>
                <HandGradedNote isSaving={isSaving} reviewer={organizationName} />
              </div>
            ) : (
              <PanelGroup direction='vertical'>
                {/* Top: Code Editor */}
                <Panel defaultSize={70} minSize={30}>
                  <div className='h-full bg-white rounded-lg overflow-hidden border border-gray-200'>
                    <CodeEditorPanel question={question} />
                  </div>
                </Panel>

                <PanelResizeHandle className='h-2 cursor-row-resize' />

                {/* Bottom: Test Cases + Results (tabbed) */}
                <Panel defaultSize={30} minSize={15}>
                  <div className='h-full bg-white rounded-lg overflow-hidden border border-gray-200'>
                    <TestResultsPanel
                      testCases={testCases}
                      functionName={question.functionName}
                      results={testResults}
                      isRunning={isRunning}
                      onRunTests={handleRunTests}
                      onSubmitCode={handleSubmitCode}
                      isSubmitting={isSubmitting}
                      history={history}
                      onRestoreCode={handleRestoreCode}
                    />
                  </div>
                </Panel>
              </PanelGroup>
            )}
          </Panel>
        </PanelGroup>
      </div>
    </div>
  );
};

const HandGradedNote = ({ isSaving, reviewer }: { isSaving: boolean; reviewer: string | null }) => (
  <div className='flex items-center justify-between gap-3 border-t border-gray-200 px-4 py-2.5 text-sm text-gray-500'>
    <span className='flex items-center gap-1.5'>
      <RiUserLine className='size-4' />
      {reviewer ?? 'The hiring team'} reviews this answer. There are no tests to run.
    </span>
    <span className='flex items-center gap-1 shrink-0'>
      {isSaving ? (
        'Saving…'
      ) : (
        <>
          <RiCheckLine className='size-4' /> Saved as you type
        </>
      )}
    </span>
  </div>
);
