import { Button } from '@coderscreen/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@coderscreen/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@coderscreen/ui/dropdown';
import { SmallHeader } from '@coderscreen/ui/heading';
import { Input } from '@coderscreen/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRoot,
  TableRow,
} from '@coderscreen/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@coderscreen/ui/tabs';
import { MutedText } from '@coderscreen/ui/typography';
import {
  RiAddLine,
  RiBookLine,
  RiCheckboxCircleLine,
  RiCheckLine,
  RiCloseLine,
  RiContactsBookUploadLine,
  RiDeleteBinLine,
  RiFileTextLine,
  RiLightbulbLine,
  RiPencilLine,
  RiTimeLine,
} from '@remixicon/react';
import { useNavigate } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { ConfirmDeleteDialog } from '@/components/common/ConfirmDeleteDialog';
import { EmptyStateIcon } from '@/components/common/EmptyStateIcon';
import { Pagination } from '@/components/common/Pagination';
import { TemplatePicker } from '@/components/questions/TemplatePicker';
import {
  useAddTemplateQuestion,
  useDeleteQuestion,
  useLinkQuestion,
  useUpdateAssessment,
} from '@/query/assessment.query';
import { useQuestionLibrary } from '@/query/questionLibrary.query';

interface QuestionItem {
  id: string;
  questionId?: string;
  title: string;
  kind?: 'code' | 'written';
  description: Record<string, unknown>;
  position: number;
  points: number;
  timeLimitSeconds: number | null;
  // Per-language map (function-mode languages have entries).
  starterCode: Record<string, string>;
  testCases?: {
    id: string;
    label: string;
    args: unknown[];
    expectedReturn: unknown;
    isHidden: boolean;
    position: number;
  }[];
}

interface AssessmentQuestionsTabProps {
  assessment: {
    id: string;
    timeLimitSeconds?: number | null;
    questions?: QuestionItem[];
    questionsPagination?: {
      page: number;
      limit: number;
      totalCount: number;
      totalPages: number;
    };
  };
  onQuestionsPageChange?: (page: number) => void;
}

export const AssessmentQuestionsTab = ({
  assessment,
  onQuestionsPageChange,
}: AssessmentQuestionsTabProps) => {
  const navigate = useNavigate();
  const [addDialogTab, setAddDialogTab] = useState<AddTab | null>(null);

  const questions = assessment.questions ?? [];
  const sortedQuestions = [...questions].sort((a, b) => a.position - b.position);
  const totalPoints = sortedQuestions.reduce((sum, q) => sum + (q.points ?? 0), 0);

  const goToNewQuestion = () => {
    navigate({
      to: '/assessments/$assessmentId/questions/new',
      params: { assessmentId: assessment.id },
    });
  };

  const goToEditQuestion = (questionId: string) => {
    navigate({
      to: '/assessments/$assessmentId/questions/$questionId/edit',
      params: { assessmentId: assessment.id, questionId },
    });
  };

  return (
    <div className='py-6'>
      {/* Questions header */}
      <div className='flex items-center justify-between mb-4'>
        <MutedText>
          {sortedQuestions.length} question{sortedQuestions.length !== 1 ? 's' : ''}
          {sortedQuestions.length > 0 ? ` · ${totalPoints} total points` : ''}
        </MutedText>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button icon={RiAddLine}>Add Question</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align='end'>
            <DropdownMenuItem onClick={() => setAddDialogTab('templates')}>
              <RiLightbulbLine className='size-4 mr-2' />
              From templates
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setAddDialogTab('library')}>
              <RiContactsBookUploadLine className='size-4 mr-2' />
              From your questions
            </DropdownMenuItem>
            <DropdownMenuItem onClick={goToNewQuestion}>
              <RiFileTextLine className='size-4 mr-2' />
              Write a new question
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <AddQuestionsDialog
        tab={addDialogTab}
        onTabChange={setAddDialogTab}
        assessmentId={assessment.id}
        existingQuestionIds={questions.map((q) => q.questionId ?? '')}
        nextPosition={sortedQuestions.length}
      />

      {/* Questions table */}
      <TableRoot>
        <Table>
          <TableHead>
            <TableRow>
              <TableHeaderCell className='w-12'>#</TableHeaderCell>
              <TableHeaderCell>Title</TableHeaderCell>
              <TableHeaderCell>Test Cases</TableHeaderCell>
              <TableHeaderCell>Points</TableHeaderCell>
              <TableHeaderCell className='w-20' />
            </TableRow>
          </TableHead>
          <TableBody>
            {sortedQuestions.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5}>
                  <div className='flex flex-col items-center justify-center py-12 px-4'>
                    <EmptyStateIcon icon={RiFileTextLine} />
                    <SmallHeader className='mt-4'>No questions yet</SmallHeader>
                    <MutedText>
                      Start from a ready-made question with tests, or write your own.
                    </MutedText>
                    <div className='flex items-center gap-2 mt-4'>
                      <Button
                        variant='primary'
                        icon={RiLightbulbLine}
                        onClick={() => setAddDialogTab('templates')}
                      >
                        Browse templates
                      </Button>
                      <Button variant='secondary' icon={RiAddLine} onClick={goToNewQuestion}>
                        Write your own
                      </Button>
                    </div>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              sortedQuestions.map((question, index) => (
                <QuestionRow
                  key={question.id}
                  question={question}
                  index={index}
                  assessmentId={assessment.id}
                  onEdit={() => goToEditQuestion(question.id)}
                />
              ))
            )}
          </TableBody>
        </Table>
      </TableRoot>

      {assessment.questionsPagination && onQuestionsPageChange && (
        <Pagination
          page={assessment.questionsPagination.page}
          totalPages={assessment.questionsPagination.totalPages}
          onPageChange={onQuestionsPageChange}
        />
      )}
    </div>
  );
};

interface TimeLimitControlProps {
  assessmentId: string;
  timeLimitSeconds: number | null;
}

const _TimeLimitControl = ({ assessmentId, timeLimitSeconds }: TimeLimitControlProps) => {
  const [isEditing, setIsEditing] = useState(false);
  const [minutes, setMinutes] = useState(
    timeLimitSeconds ? String(Math.floor(timeLimitSeconds / 60)) : ''
  );
  const { updateAssessment, isLoading } = useUpdateAssessment();

  const handleSave = async () => {
    const value = minutes.trim();
    const newLimit = value && Number(value) > 0 ? Number(value) * 60 : null;
    await updateAssessment({
      id: assessmentId,
      data: { timeLimitSeconds: newLimit },
    });
    setIsEditing(false);
  };

  const handleCancel = () => {
    setMinutes(timeLimitSeconds ? String(Math.floor(timeLimitSeconds / 60)) : '');
    setIsEditing(false);
  };

  const displayText = timeLimitSeconds
    ? `${Math.floor(timeLimitSeconds / 60)} minutes`
    : 'No limit';

  return (
    <div className='flex items-center gap-2'>
      <RiTimeLine className='size-4 text-gray-400' />
      <span className='text-sm text-gray-500'>Time Limit:</span>

      {isEditing ? (
        <>
          <Input
            type='number'
            min={1}
            placeholder='No limit'
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleSave();
              }
              if (e.key === 'Escape') handleCancel();
            }}
            className='w-24 h-7 text-sm'
            autoFocus
          />
          <span className='text-sm text-gray-400'>min</span>
          <Button
            type='button'
            variant='ghost'
            className='p-0.5'
            onClick={handleSave}
            isLoading={isLoading}
          >
            {!isLoading && <RiCheckLine className='size-4 text-green-600' />}
          </Button>
          <Button type='button' variant='ghost' className='p-0.5' onClick={handleCancel}>
            <RiCloseLine className='size-4 text-gray-400' />
          </Button>
        </>
      ) : (
        <>
          <span className='text-sm font-medium text-gray-900'>{displayText}</span>
          <Button
            type='button'
            variant='ghost'
            className='p-0.5'
            onClick={() => setIsEditing(true)}
          >
            <RiPencilLine className='size-3.5 text-gray-400' />
          </Button>
        </>
      )}
    </div>
  );
};

interface QuestionRowProps {
  question: QuestionItem;
  index: number;
  assessmentId: string;
  onEdit: () => void;
}

const QuestionRow = ({ question, index, assessmentId, onEdit }: QuestionRowProps) => {
  const { deleteQuestion } = useDeleteQuestion(assessmentId);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const testCases = question.testCases ?? [];

  return (
    <>
      <TableRow className='cursor-pointer hover:bg-gray-50' onClick={onEdit}>
        <TableCell className='text-gray-500 font-medium'>{index + 1}</TableCell>
        <TableCell>{question.title}</TableCell>
        <TableCell>
          {question.kind === 'written' ? (
            <span className='text-gray-500'>Written · graded by hand</span>
          ) : testCases.length === 0 ? (
            <span className='text-gray-500'>Graded by hand</span>
          ) : (
            <span className='inline-flex items-center gap-1 text-gray-500'>
              <RiCheckboxCircleLine className='size-3.5' />
              {testCases.length}
            </span>
          )}
        </TableCell>
        <TableCell className='text-gray-700 font-medium'>{question.points}</TableCell>
        <TableCell>
          <Button
            variant='ghost'
            className='p-1 text-red-500 hover:text-red-600'
            onClick={(e) => {
              e.stopPropagation();
              setDeleteOpen(true);
            }}
          >
            <RiDeleteBinLine className='size-4' />
          </Button>
        </TableCell>
      </TableRow>
      <ConfirmDeleteDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        onConfirm={() => {
          deleteQuestion(question.id).catch(() => {});
          setDeleteOpen(false);
        }}
        title='Remove question?'
        description={`New candidates won't see "${question.title}". Candidates who already took it keep their answers and scores. The question stays in your library.`}
        confirmLabel='Remove'
      />
    </>
  );
};

// === Add Questions Dialog ===

type AddTab = 'templates' | 'library';

interface AddQuestionsDialogProps {
  /** Which tab is open, or null when the dialog is closed. */
  tab: AddTab | null;
  onTabChange: (tab: AddTab | null) => void;
  assessmentId: string;
  existingQuestionIds: string[];
  nextPosition: number;
}

const AddQuestionsDialog = ({
  tab,
  onTabChange,
  assessmentId,
  existingQuestionIds,
  nextPosition,
}: AddQuestionsDialogProps) => {
  const { addTemplateQuestion } = useAddTemplateQuestion(assessmentId);
  const { linkQuestion } = useLinkQuestion(assessmentId);
  // Several questions can be added before the assessment refetches, so don't
  // trust nextPosition alone for the second one.
  const lastPosition = useRef(-1);

  const takePosition = () => {
    const position = Math.max(nextPosition, lastPosition.current + 1);
    lastPosition.current = position;
    return position;
  };

  return (
    <Dialog open={tab !== null} onOpenChange={(open) => !open && onTabChange(null)}>
      <DialogContent className='sm:max-w-4xl'>
        <DialogHeader>
          <DialogTitle>Add questions</DialogTitle>
          <DialogDescription>
            Templates come with test cases, so they're graded automatically as soon as you add them.
          </DialogDescription>
        </DialogHeader>

        <Tabs value={tab ?? 'templates'} onValueChange={(v) => onTabChange(v as AddTab)}>
          <TabsList variant='solid'>
            <TabsTrigger value='templates'>Templates</TabsTrigger>
            <TabsTrigger value='library'>Your questions</TabsTrigger>
          </TabsList>
        </Tabs>

        {tab === 'library' ? (
          <LibraryQuestionList
            existingQuestionIds={existingQuestionIds}
            onAdd={(libraryQuestionId) =>
              linkQuestion({ libraryQuestionId, position: takePosition() })
            }
          />
        ) : (
          <TemplatePicker
            actionLabel='Add to assessment'
            onUse={(template) =>
              addTemplateQuestion({ templateId: template.id, position: takePosition() })
            }
          />
        )}

        <DialogFooter>
          <Button variant='secondary' onClick={() => onTabChange(null)}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

const LibraryQuestionList = ({
  existingQuestionIds,
  onAdd,
}: {
  existingQuestionIds: string[];
  onAdd: (libraryQuestionId: string) => Promise<unknown>;
}) => {
  const { questions, isLoading } = useQuestionLibrary();
  const [search, setSearch] = useState('');
  const [addingId, setAddingId] = useState<string | null>(null);

  const availableQuestions = (questions ?? []).filter((q) => !existingQuestionIds.includes(q.id));

  const filteredQuestions = search.trim()
    ? availableQuestions.filter((q) => q.title.toLowerCase().includes(search.toLowerCase()))
    : availableQuestions;

  const handleAdd = async (id: string) => {
    setAddingId(id);
    try {
      await onAdd(id);
    } catch {
      // The mutation already showed what went wrong.
    } finally {
      setAddingId(null);
    }
  };

  return (
    <div className='h-[60vh] flex flex-col gap-3'>
      <Input
        type='search'
        placeholder='Search your questions'
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />

      <div className='flex-1 overflow-y-auto'>
        {isLoading ? (
          <p className='text-sm text-gray-500 text-center py-8'>Loading questions...</p>
        ) : filteredQuestions.length === 0 ? (
          <div className='text-center py-8'>
            <EmptyStateIcon icon={RiBookLine} />
            <p className='text-sm text-gray-500 mt-2'>
              {availableQuestions.length === 0
                ? 'All your questions are already in this assessment, or you have none yet. Try a template.'
                : 'No matching questions found.'}
            </p>
          </div>
        ) : (
          <TableRoot>
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Title</TableHeaderCell>
                  <TableHeaderCell className='w-24' />
                </TableRow>
              </TableHead>
              <TableBody>
                {filteredQuestions.map((q) => (
                  <TableRow key={q.id}>
                    <TableCell>{q.title}</TableCell>
                    <TableCell>
                      <Button
                        variant='secondary'
                        icon={RiAddLine}
                        onClick={() => handleAdd(q.id)}
                        isLoading={addingId === q.id}
                        disabled={addingId !== null}
                      >
                        Add
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableRoot>
        )}
      </div>
    </div>
  );
};
