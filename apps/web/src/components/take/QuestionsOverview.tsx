import { Button } from '@coderscreen/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@coderscreen/ui/dialog';
import { RiCodeLine, RiFileTextLine, RiSendPlaneLine } from '@remixicon/react';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTakeAssessment } from '@/contexts/TakeAssessmentContext';
import { useSubmitAssessment } from '@/query/candidateAssessment.query';

type Progress = 'submitted' | 'draft' | 'answered' | 'not_started';

const PROGRESS_LABELS: Record<Progress, string> = {
  submitted: 'Submitted',
  draft: 'Draft',
  answered: 'Answered',
  not_started: 'Not started',
};

const PROGRESS_STYLES: Record<Progress, string> = {
  submitted: 'bg-green-50 text-green-700',
  draft: 'bg-blue-50 text-blue-700',
  answered: 'bg-green-50 text-green-700',
  not_started: 'bg-gray-100 text-gray-500',
};

const isHandGraded = (q: unknown) => (q as { gradedBy?: string }).gradedBy === 'hand';
const isWritten = (q: unknown) => (q as { kind?: string }).kind === 'written';

export const QuestionsOverview = () => {
  const { assessment, submission, getCode, saveCurrentCode, refetch, subId, token } =
    useTakeAssessment();
  const { submitAssessment, isSubmitting } = useSubmitAssessment(subId, token);
  const [showSubmitDialog, setShowSubmitDialog] = useState(false);
  const navigate = useNavigate();

  const questions = assessment?.questions ?? [];
  const selectedLanguage = submission?.selectedLanguage ?? '';

  // "Started" means the candidate's current draft for this question diverges
  // from the starter for the selected language. With per-language buffers, the
  // comparison happens against the resolved starter for that language.
  const isStarted = (questionId: string) => {
    const code = getCode(questionId);
    if (!code) return false;
    const question = questions.find((q) => q.id === questionId);
    if (isWritten(question)) return code.trim().length > 0;
    if (!selectedLanguage) return false;
    const resolved =
      (question as { resolvedStarterCode?: Record<string, string> } | undefined)
        ?.resolvedStarterCode ?? {};
    const starter = resolved[selectedLanguage] ?? '';
    return code !== starter && code.trim().length > 0;
  };

  const questionProgress = (q: (typeof questions)[number]): Progress => {
    // Answers graded by hand are only ever saved, never submitted on their own.
    if (isHandGraded(q)) return isStarted(q.id) ? 'answered' : 'not_started';
    if (q.bestScore !== null && q.maxScore !== null) return 'submitted';
    return isStarted(q.id) ? 'draft' : 'not_started';
  };
  const hasTested = questions.some((q) => !isHandGraded(q));
  const untouched = questions.filter((q) => questionProgress(q) === 'not_started');

  const handleSelectQuestion = (questionId: string) => {
    saveCurrentCode();
    navigate({
      to: '/take/$subId/question/$questionId',
      params: { subId, questionId },
      search: { token },
    });
  };

  const handleSubmit = async () => {
    try {
      await saveCurrentCode();
      await submitAssessment();
    } catch {
      // The mutation already toasts the reason. Close regardless and refetch:
      // a submit only fails when the attempt is no longer in progress (expired,
      // or already submitted in another tab), and leaving the dialog open just
      // invites the candidate to keep clicking a button that cannot succeed.
      refetch();
    }
    setShowSubmitDialog(false);
  };

  return (
    <>
      <div className='flex-1 overflow-y-auto'>
        <div className='max-w-3xl mx-auto px-6 py-10'>
          <h1 className='text-xl font-semibold text-gray-900 mb-1'>Questions</h1>
          <p className='text-gray-500 mb-6'>
            Click a question to start. You can switch between questions at any time.
          </p>

          <div className='grid grid-cols-1 sm:grid-cols-2 gap-4 mb-8'>
            {questions.map((q, i) => {
              const progress = questionProgress(q);
              const bestScore = q.bestScore;
              const maxScore = q.maxScore;
              const hasSubmission = bestScore !== null && maxScore !== null;
              const isPerfect = hasSubmission && bestScore === maxScore && maxScore > 0;
              const isPartial = hasSubmission && !isPerfect && (bestScore ?? 0) > 0;
              const scorePillClass = !hasSubmission
                ? 'bg-gray-100 text-gray-500'
                : isPerfect
                  ? 'bg-green-100 text-green-700'
                  : isPartial
                    ? 'bg-amber-100 text-amber-700'
                    : 'bg-red-100 text-red-700';
              return (
                <button
                  type='button'
                  key={q.id}
                  onClick={() => handleSelectQuestion(q.id)}
                  className='text-left border border-gray-200 rounded-lg p-4 hover:border-blue-300 hover:shadow-sm transition-all group cursor-pointer'
                >
                  <div className='flex items-start justify-between'>
                    <div className='flex items-center gap-2.5'>
                      <span className='flex items-center justify-center w-8 h-8 rounded-full bg-gray-100 text-sm font-semibold text-gray-600 group-hover:bg-blue-50 group-hover:text-blue-600 transition-colors'>
                        {i + 1}
                      </span>
                      <span className='font-medium text-gray-900'>{q.title}</span>
                    </div>
                    {isWritten(q) ? (
                      <RiFileTextLine className='size-5 text-gray-300 group-hover:text-blue-400 transition-colors mt-1' />
                    ) : (
                      <RiCodeLine className='size-5 text-gray-300 group-hover:text-blue-400 transition-colors mt-1' />
                    )}
                  </div>
                  <div className='mt-3 ml-10 flex items-center gap-2'>
                    <span
                      className={`inline-flex items-center text-sm font-medium px-2.5 py-0.5 rounded-full ${PROGRESS_STYLES[progress]}`}
                    >
                      {PROGRESS_LABELS[progress]}
                    </span>
                    {isHandGraded(q) ? (
                      <span className='text-sm text-gray-500'>Reviewed by the team</span>
                    ) : (
                      <span
                        className={`inline-flex items-center text-sm font-medium px-2.5 py-0.5 rounded-full ${scorePillClass}`}
                      >
                        {hasSubmission ? `Best: ${bestScore}/${maxScore}` : '-'}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          <div className='flex justify-end'>
            <Button icon={RiSendPlaneLine} onClick={() => setShowSubmitDialog(true)}>
              Submit assessment
            </Button>
          </div>
        </div>
      </div>

      <Dialog open={showSubmitDialog} onOpenChange={setShowSubmitDialog}>
        <DialogContent className='sm:max-w-md'>
          <DialogHeader>
            <DialogTitle>Submit assessment?</DialogTitle>
            <DialogDescription>
              {hasTested
                ? "This ends the assessment. Your latest code on each question is graded against all tests, and your best result per question counts, whether it's an answer you submitted or your latest code. "
                : 'This ends the assessment and sends your answers to the team. '}
              You won't be able to change anything after this.
            </DialogDescription>
          </DialogHeader>
          {untouched.length > 0 && (
            <div className='px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-800'>
              You haven't started{' '}
              {untouched.length === questions.length
                ? 'any of the questions'
                : untouched.map((q) => q.title).join(', ')}
              .
            </div>
          )}
          <DialogFooter>
            <Button variant='secondary' onClick={() => setShowSubmitDialog(false)}>
              Cancel
            </Button>
            <Button icon={RiSendPlaneLine} onClick={handleSubmit} isLoading={isSubmitting}>
              Submit
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};
