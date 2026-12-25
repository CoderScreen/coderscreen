import { Button } from '@coderscreen/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@coderscreen/ui/select';
import { RiCodeLine, RiListCheck2, RiPlayLine, RiTimeLine } from '@remixicon/react';
import { useState } from 'react';
import { LanguageIcon } from '@/components/common/LanguageIcon';
import { useTakeAssessment } from '@/contexts/TakeAssessmentContext';
import { siteConfig } from '@/lib/siteConfig';
import { useStartAssessment } from '@/query/candidateAssessment.query';

const LANGUAGE_LABELS: Record<string, string> = {
  typescript: 'TypeScript',
  javascript: 'JavaScript',
  python: 'Python',
  bash: 'Bash',
  rust: 'Rust',
  'c++': 'C++',
  c: 'C',
  java: 'Java',
  go: 'Go',
  php: 'PHP',
  ruby: 'Ruby',
};

export const AssessmentStartView = () => {
  const { assessment, submission, organizationName, subId, token } = useTakeAssessment();
  const { startAssessment, isLoading } = useStartAssessment(subId, token);
  const [selectedLanguage, setSelectedLanguage] = useState<string>('');

  if (!assessment) return null;

  const candidateName = submission?.candidateName ?? '';
  const startBy = (submission as { startBy?: string | null } | undefined)?.startBy ?? null;
  const closed = (assessment as { status?: string }).status === 'archived';
  const lapsed = !!startBy && new Date(startBy) < new Date();

  if (closed || lapsed) {
    return (
      <div className='flex items-center justify-center min-h-screen bg-gray-50'>
        <div className='w-full max-w-lg mx-4 bg-white rounded-xl border border-gray-200 shadow-sm p-8 text-center'>
          <div className='inline-flex items-center justify-center w-12 h-12 rounded-full bg-gray-100 mb-4'>
            <RiTimeLine className='w-6 h-6 text-gray-500' />
          </div>
          <h1 className='text-xl font-semibold text-gray-900'>{assessment.title}</h1>
          <p className='text-sm text-gray-600 mt-3'>
            {closed
              ? 'This assessment is no longer accepting candidates.'
              : `This invite expired on ${new Date(startBy as string).toLocaleString()}.`}{' '}
            If you think this is a mistake, reply to the email you were invited from.
          </p>
        </div>
      </div>
    );
  }

  const questions = assessment.questions as { kind?: string; gradedBy?: string }[];
  const hasCode = questions.some((q) => q.kind !== 'written');
  const hasTested = questions.some((q) => q.gradedBy !== 'hand');
  const hasHandGraded = questions.some((q) => q.gradedBy === 'hand');

  const formatTimeLimit = (seconds: number) => {
    if (seconds >= 3600) {
      const hours = Math.floor(seconds / 3600);
      const mins = Math.round((seconds % 3600) / 60);
      return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
    }
    return `${Math.round(seconds / 60)} minutes`;
  };

  const handleStart = async () => {
    if (hasCode && !selectedLanguage) return;
    try {
      await startAssessment(hasCode ? { selectedLanguage } : {});
    } catch {
      // The mutation already toasts the reason (for example, the link expired).
    }
  };

  return (
    <div className='flex items-center justify-center min-h-screen bg-gray-50'>
      <div className='w-full max-w-lg mx-4'>
        <div className='bg-white rounded-xl border border-gray-200 shadow-sm p-8'>
          <div className='text-center mb-6'>
            <div className='inline-flex items-center justify-center w-12 h-12 rounded-full bg-blue-50 mb-4'>
              <RiCodeLine className='w-6 h-6 text-blue-600' />
            </div>
            <h1 className='text-2xl font-bold text-gray-900'>{assessment.title}</h1>
            <p className='text-base text-gray-700 mt-3'>
              {candidateName ? `Hi ${candidateName}, ` : ''}
              {organizationName
                ? `${organizationName} invited you to this assessment.`
                : 'You were invited to this assessment.'}
            </p>
            {startBy && (
              <p className='text-sm text-gray-500 mt-2'>
                Start by {new Date(startBy).toLocaleString()}
              </p>
            )}
          </div>

          <div className='flex items-center justify-center gap-4 mb-6'>
            {assessment.timeLimitSeconds && (
              <div className='flex items-center gap-1.5 text-sm text-gray-600'>
                <RiTimeLine className='w-4 h-4' />
                <span>{formatTimeLimit(assessment.timeLimitSeconds)}</span>
              </div>
            )}
            <div className='flex items-center gap-1.5 text-sm text-gray-600'>
              <RiListCheck2 className='w-4 h-4' />
              <span>
                {assessment.questions.length} question{assessment.questions.length !== 1 ? 's' : ''}
              </span>
            </div>
          </div>

          {assessment.description && (
            <div className='mb-6 rounded-lg border border-gray-200 bg-gray-50 p-4'>
              <p className='text-xs font-medium uppercase tracking-wide text-gray-500 mb-1.5'>
                Instructions{organizationName ? ` from ${organizationName}` : ''}
              </p>
              <p className='text-sm text-gray-700 whitespace-pre-wrap'>{assessment.description}</p>
            </div>
          )}

          <div className='mb-6'>
            <p className='text-sm font-medium text-gray-900 mb-2'>How it works</p>
            <ul className='list-disc pl-5 space-y-1 text-sm text-gray-600'>
              <li>Work on the questions in any order and switch between them anytime.</li>
              {hasTested && (
                <>
                  <li>
                    <strong className='font-medium text-gray-800'>Run</strong> checks your code
                    against the example tests. Your work is saved as you type.
                  </li>
                  <li>
                    <strong className='font-medium text-gray-800'>Submit answer</strong> grades your
                    code against all tests, including hidden ones, and shows how many pass.
                  </li>
                  <li>
                    When you finish, your latest code is graded too. Your best result on each
                    question counts, so trying something new never costs you a passing answer.
                  </li>
                </>
              )}
              {hasHandGraded && (
                <li>
                  {hasTested ? 'Some questions are' : 'Your answers are'} reviewed by{' '}
                  {organizationName ?? 'the hiring team'}. Write your answer and it's saved as you
                  type; there's nothing to run.
                </li>
              )}
              <li>When you're done, press Submit assessment.</li>
            </ul>
          </div>

          <div className='space-y-4'>
            {hasCode && (
              <div>
                {/* biome-ignore lint/a11y/noLabelWithoutControl: captions a Radix Select (custom control biome can't detect as an input) */}
                <label className='block text-sm font-medium text-gray-700 mb-1.5'>
                  Programming Language
                </label>
                <Select value={selectedLanguage} onValueChange={setSelectedLanguage}>
                  <SelectTrigger>
                    <SelectValue placeholder='Select a language...' />
                  </SelectTrigger>
                  <SelectContent>
                    {assessment.allowedLanguages.map((lang) => (
                      <SelectItem key={lang} value={lang}>
                        <div className='flex items-center gap-2'>
                          <LanguageIcon language={lang} />
                          <span>{LANGUAGE_LABELS[lang] ?? lang}</span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className='bg-amber-50 border border-amber-200 rounded-lg p-3'>
              <p className='text-sm text-amber-800'>
                {assessment.timeLimitSeconds
                  ? 'Once you start, the timer keeps running even if you close the tab. When it runs out, your latest answers are submitted automatically.'
                  : 'There is no time limit, but make sure you have a stable internet connection.'}
              </p>
            </div>

            <p className='text-sm text-gray-500'>
              By starting, you agree to this session being recorded so{' '}
              {organizationName ?? 'the hiring team'} can review how you worked. That covers what
              you write, pastes, test runs and when you leave this tab, but not audio or video. See
              our{' '}
              <a
                href={siteConfig.externalRoutes.privacyPolicy}
                target='_blank'
                rel='noreferrer'
                className='underline hover:text-gray-900'
              >
                privacy policy
              </a>
              .
            </p>

            <Button
              className='w-full'
              icon={RiPlayLine}
              onClick={handleStart}
              isLoading={isLoading}
              disabled={hasCode && !selectedLanguage}
            >
              Start Assessment
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
