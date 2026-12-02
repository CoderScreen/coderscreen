import type {
  FunctionModeLanguage,
  Parameter,
  Signature,
  TypeString,
} from '@coderscreen/common/types';
import { Button } from '@coderscreen/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@coderscreen/ui/dialog';
import { Divider } from '@coderscreen/ui/divider';
import { SmallHeader } from '@coderscreen/ui/heading';
import { Input } from '@coderscreen/ui/input';
import { Label } from '@coderscreen/ui/label';
import { Switch } from '@coderscreen/ui/switch';
import { Tabs, TabsList, TabsTrigger } from '@coderscreen/ui/tabs';
import { Textarea } from '@coderscreen/ui/textarea';
import { MutedText } from '@coderscreen/ui/typography';
import { RiAddLine, RiAlertLine, RiArrowLeftLine, RiSaveLine } from '@remixicon/react';
import { Link, useBlocker, useNavigate } from '@tanstack/react-router';
import { EditorContent, useEditor } from '@tiptap/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ConfirmDeleteDialog } from '@/components/common/ConfirmDeleteDialog';
import { questionDescriptionExtensions } from '@/components/questions/descriptionExtensions';
import { SignatureEditor } from '@/components/questions/SignatureEditor';
import { TestCaseRow, type TestCaseRowData } from '@/components/questions/TestCaseRow';
import { tiptapContentClass } from '@/components/room/tiptap/editorStyles';
import { TipTapHeader } from '@/components/room/tiptap/TipTapHeader';
import { useCreateQuestion, useUpdateQuestion } from '@/query/assessment.query';
import { useUploadQuestionImage } from '@/query/asset.query';
import { useCreateQuestionLibrary, useUpdateQuestionLibrary } from '@/query/questionLibrary.query';

type Context = 'library' | 'assessment';
type Mode = 'create' | 'edit';
type Kind = 'code' | 'written';

interface SavedTestCase {
  id: string;
  label: string;
  args: unknown[];
  expectedReturn: unknown;
  isHidden: boolean;
  position: number;
}

interface QuestionShape {
  id: string;
  title: string;
  kind?: Kind;
  description: Record<string, unknown>;
  referenceAnswer?: string | null;
  position?: number;
  points?: number;
  timeLimitSeconds: number | null;
  functionName: string;
  parameters: Parameter[];
  returnType: TypeString;
  starterCode: Partial<Record<FunctionModeLanguage, string>>;
  blankStarter?: boolean;
  testCases?: SavedTestCase[];
  usage?: QuestionUsage;
}

// Where else this question lives. Library questions are shared by every
// assessment that uses them, so edits made here land in all of them.
interface QuestionUsage {
  assessmentCount: number;
  candidateCount: number;
}

interface QuestionEditorProps {
  context: Context;
  mode: Mode;
  question?: QuestionShape;
  // Assessment-only fields:
  assessmentId?: string;
  nextPosition?: number;
}

/** A test case being edited. `key` is stable for React; `id` is set once it's saved. */
interface DraftTestCase extends TestCaseRowData {
  key: string;
  id?: string;
}

interface Draft {
  title: string;
  kind: Kind;
  points: number;
  description: Record<string, unknown>;
  referenceAnswer: string;
  signature: Signature;
  starterOverrides: Partial<Record<FunctionModeLanguage, string>>;
  blankStarter: boolean;
  testCases: DraftTestCase[];
}

const NEW_DESCRIPTION_DOC = { type: 'doc', content: [{ type: 'paragraph' }] };

const draftFromQuestion = (question?: QuestionShape): Draft => ({
  title: question?.title ?? '',
  kind: question?.kind ?? 'code',
  points: question?.points ?? 100,
  description: question?.description ?? NEW_DESCRIPTION_DOC,
  referenceAnswer: question?.referenceAnswer ?? '',
  signature: {
    functionName: question?.functionName ?? '',
    parameters: question?.parameters ?? [],
    returnType: question?.returnType ?? 'null',
  },
  starterOverrides: question?.starterCode ?? {},
  blankStarter: question?.blankStarter ?? false,
  testCases: [...(question?.testCases ?? [])]
    .sort((a, b) => a.position - b.position)
    .map((tc) => ({
      key: tc.id,
      id: tc.id,
      label: tc.label,
      args: tc.args,
      expectedReturn: tc.expectedReturn,
      isHidden: tc.isHidden,
    })),
});

// What gets saved, so two drafts that would save the same thing compare equal.
const savedForm = (d: Draft) =>
  JSON.stringify({
    ...d,
    testCases: d.testCases.map(({ id, label, args, expectedReturn, isHidden }) => ({
      id,
      label,
      args,
      expectedReturn,
      isHidden,
    })),
  });

export const QuestionEditor = ({
  context,
  mode,
  question,
  assessmentId,
  nextPosition = 0,
}: QuestionEditorProps) => {
  const navigate = useNavigate();

  const libCreate = useCreateQuestionLibrary();
  const libUpdate = useUpdateQuestionLibrary();
  const aqCreate = useCreateQuestion(assessmentId ?? '');
  const aqUpdate = useUpdateQuestion(assessmentId ?? '');
  const isSaving =
    libCreate.isLoading || libUpdate.isLoading || aqCreate.isLoading || aqUpdate.isLoading;

  const [draft, setDraft] = useState<Draft>(() => draftFromQuestion(question));
  // What the server has. Saves only send the parts that differ from it.
  const [baseline, setBaseline] = useState<Draft>(() => draftFromQuestion(question));
  const isDirty = savedForm(draft) !== savedForm(baseline);

  const [titleError, setTitleError] = useState<string | null>(null);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [reviewPromptOpen, setReviewPromptOpen] = useState(false);
  const [confirmWrittenOpen, setConfirmWrittenOpen] = useState(false);
  // Set right before navigating away on purpose (after creating), so the
  // unsaved-changes prompt doesn't fire.
  const leavingOnPurpose = useRef(false);

  const { uploadImage, isUploading: isUploadingImage } = useUploadQuestionImage();
  const imageInputRef = useRef<HTMLInputElement>(null);
  // Paste and drop handlers are set once when the editor is created, so they
  // reach the latest upload function through a ref.
  const insertImagesRef = useRef<(files: File[]) => void>(() => {});

  const editor = useEditor({
    extensions: questionDescriptionExtensions,
    content: draft.description,
    editorProps: {
      attributes: { class: tiptapContentClass('p-3 min-h-[160px]') },
      handlePaste: (_view, event) => {
        const images = imageFiles(event.clipboardData?.files);
        if (images.length === 0) return false;
        insertImagesRef.current(images);
        return true;
      },
      handleDrop: (_view, event, _slice, moved) => {
        const images = moved ? [] : imageFiles(event.dataTransfer?.files);
        if (images.length === 0) return false;
        event.preventDefault();
        insertImagesRef.current(images);
        return true;
      },
    },
    onUpdate: ({ editor }) => setDraft((d) => ({ ...d, description: editor.getJSON() })),
  });

  insertImagesRef.current = (files: File[]) => {
    for (const file of files) {
      readAsDataUrl(file)
        .then((dataUrl) => uploadImage(dataUrl))
        .then(({ url }) => editor?.chain().focus().setImage({ src: url, alt: file.name }).run())
        .catch(() => {
          // The upload already showed what went wrong.
        });
    }
  };

  // Take fresh data from the server (after a save, or someone else's edit),
  // but never over edits that haven't been saved.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only reacts to new server data
  useEffect(() => {
    if (!question || isDirty) return;
    const fresh = draftFromQuestion(question);
    setDraft(fresh);
    setBaseline(fresh);
    if (editor && JSON.stringify(editor.getJSON()) !== JSON.stringify(fresh.description)) {
      editor.commands.setContent(fresh.description, false);
    }
  }, [question]);

  const blocker = useBlocker({
    shouldBlockFn: () => isDirty && !leavingOnPurpose.current,
    enableBeforeUnload: () => isDirty && !leavingOnPurpose.current,
    withResolver: true,
  });

  const casesToReview = draft.testCases.filter((tc) => tc.needsReview).length;

  const save = useCallback(async () => {
    if (!draft.title.trim()) {
      setTitleError('Add a title before saving.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setTitleError(null);

    const testCases = draft.testCases.map(({ id, label, args, expectedReturn, isHidden }) => ({
      id: id as `qltc_${string}` | undefined,
      label,
      args,
      expectedReturn,
      isHidden,
    }));
    const details = {
      title: draft.title.trim(),
      kind: draft.kind,
      description: draft.description,
      referenceAnswer: draft.referenceAnswer.trim() || null,
    };
    const signature = {
      functionName: draft.signature.functionName,
      parameters: draft.signature.parameters,
      returnType: draft.signature.returnType,
      starterCode: draft.starterOverrides,
      blankStarter: draft.blankStarter,
    };
    const content = { ...details, ...signature, testCases };

    // On edit, leave out sections that didn't change, so an old question with
    // something the editor can't save (say, no function name) can still get a
    // new title. Tests go along with any change to the function, since the
    // server drops tests that no longer fit a signature it gets without them.
    const changed = (pick: (d: Draft) => unknown) =>
      JSON.stringify(pick(draft)) !== JSON.stringify(pick(baseline));
    const functionChanged = changed((d) => d.signature);
    const starterChanged = changed((d) => [d.starterOverrides, d.blankStarter]);
    const testsChanged = changed((d) => JSON.parse(savedForm(d)).testCases);
    const update = {
      ...details,
      ...((functionChanged || starterChanged) && signature),
      ...((functionChanged || testsChanged) && { testCases }),
    };

    try {
      if (mode === 'create') {
        if (context === 'library') {
          const created = (await libCreate.createQuestion({
            ...content,
            timeLimitSeconds: null,
          })) as { id: string };
          leavingOnPurpose.current = true;
          navigate({ to: '/questions/$questionId/edit', params: { questionId: created.id } });
        } else {
          if (!assessmentId) return;
          const created = (await aqCreate.createQuestion({
            ...content,
            position: nextPosition,
            points: draft.points,
            timeLimitSeconds: null,
          })) as { id: string };
          leavingOnPurpose.current = true;
          navigate({
            to: '/assessments/$assessmentId/questions/$questionId/edit',
            params: { assessmentId, questionId: created.id },
          });
        }
        return;
      }

      if (!question) return;
      const result = (
        context === 'library'
          ? await libUpdate.updateQuestion({ id: question.id, data: update })
          : await aqUpdate.updateQuestion({
              questionId: question.id,
              data: { ...update, points: draft.points },
            })
      ) as { testCases?: SavedTestCase[] };

      // New cases get their ids from the response, so saving again updates
      // them instead of adding them a second time.
      const saved = result.testCases ?? [];
      const next: Draft = {
        ...draft,
        title: content.title,
        testCases: draft.testCases.map((tc, i) => ({
          ...tc,
          id: saved[i]?.id ?? tc.id,
          needsReview: false,
        })),
      };
      setDraft(next);
      setBaseline(next);
    } catch {
      // The mutation already showed the reason (for example "Test case 2: ...").
    }
  }, [
    draft,
    baseline,
    mode,
    context,
    question,
    assessmentId,
    nextPosition,
    navigate,
    libCreate,
    aqCreate,
    libUpdate,
    aqUpdate,
  ]);

  const requestSave = useCallback(() => {
    if (isSaving) return;
    if (casesToReview > 0) {
      setReviewPromptOpen(true);
      return;
    }
    save();
  }, [isSaving, casesToReview, save]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 's') {
        e.preventDefault();
        if (isDirty || mode === 'create') requestSave();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isDirty, mode, requestSave]);

  const discardChanges = () => {
    const fresh = draftFromQuestion(question);
    setDraft(fresh);
    setExpandedKey(null);
    setTitleError(null);
    editor?.commands.setContent(fresh.description, false);
  };

  // ===== Draft updates =====

  const setSignature = (next: Signature) =>
    setDraft((d) => ({
      ...d,
      signature: next,
      testCases: d.testCases.map((tc) => fitToSignature(tc, d.signature, next)),
    }));

  const addTestCase = () => {
    const key = crypto.randomUUID();
    setDraft((d) => ({
      ...d,
      testCases: [
        ...d.testCases,
        {
          key,
          label: '',
          args: d.signature.parameters.map((p) => defaultForType(p.type)),
          expectedReturn: defaultForType(d.signature.returnType),
          isHidden: false,
        },
      ],
    }));
    setExpandedKey(key);
  };

  const updateTestCase = (key: string, values: Omit<TestCaseRowData, 'needsReview'>) =>
    setDraft((d) => ({
      ...d,
      testCases: d.testCases.map((tc) =>
        tc.key === key ? { ...tc, ...values, needsReview: false } : tc
      ),
    }));

  // Written answers are graded by hand, so they keep no tests.
  const setKind = (kind: Kind) => {
    if (kind === 'written' && draft.testCases.length > 0) {
      setConfirmWrittenOpen(true);
      return;
    }
    setDraft((d) => ({ ...d, kind }));
  };

  const removeTestCase = (key: string) =>
    setDraft((d) => ({ ...d, testCases: d.testCases.filter((tc) => tc.key !== key) }));

  const signatureIsSet = draft.signature.functionName.trim().length > 0;

  const backTo =
    context === 'library'
      ? { to: '/questions' as const }
      : { to: '/assessments/$assessmentId' as const, params: { assessmentId: assessmentId ?? '' } };

  // ===== Render =====
  return (
    <div className='w-full px-4 max-w-4xl flex flex-col'>
      {/* Stays on screen while scrolling, so Save is always one click away. */}
      <div className='sticky top-0 z-10 bg-white flex items-center justify-between gap-3 py-4'>
        <div className='flex items-center gap-2'>
          <Link {...backTo}>
            {context === 'assessment' ? (
              <Button variant='ghost' icon={RiArrowLeftLine} className='-ml-1'>
                Back to questions
              </Button>
            ) : (
              <Button variant='ghost' icon={RiArrowLeftLine} className='p-1' />
            )}
          </Link>
          {context === 'library' && (
            <SmallHeader>{mode === 'create' ? 'New Question' : 'Edit Question'}</SmallHeader>
          )}
        </div>
        <div className='flex items-center gap-3'>
          {mode === 'edit' && isDirty && (
            <>
              <MutedText>Unsaved changes</MutedText>
              <Button variant='secondary' onClick={discardChanges} disabled={isSaving}>
                Discard
              </Button>
            </>
          )}
          <Button
            type='button'
            isLoading={isSaving}
            icon={mode === 'create' ? RiAddLine : RiSaveLine}
            iconPosition='right'
            disabled={mode === 'edit' && !isDirty}
            onClick={requestSave}
          >
            {mode === 'create' ? 'Create question' : 'Save'}
          </Button>
        </div>
      </div>

      <Divider />

      {mode === 'edit' && question?.usage && (
        <UsageNotice context={context} usage={question.usage} />
      )}

      {/* Question section */}
      <section>
        <div>
          <SmallHeader>Question</SmallHeader>
          <MutedText>
            The candidate sees the title and description first. Be specific about inputs, outputs,
            and constraints.
          </MutedText>
        </div>

        <div className='mt-4 space-y-4'>
          <div>
            <Label className='block text-sm font-medium text-gray-700 mb-1.5'>Answer type</Label>
            <Tabs value={draft.kind} onValueChange={(v) => setKind(v as Kind)}>
              <TabsList variant='solid'>
                <TabsTrigger value='code'>Code</TabsTrigger>
                <TabsTrigger value='written'>Written answer</TabsTrigger>
              </TabsList>
            </Tabs>
            <MutedText className='mt-1.5'>
              {draft.kind === 'written'
                ? 'Candidates type their answer in a text box. You score it by hand.'
                : 'Candidates write code. Add tests to grade it automatically, or leave them out and score it by hand.'}
            </MutedText>
          </div>

          <div className='grid grid-cols-[1fr_auto] gap-3'>
            <div>
              <Label
                htmlFor='question-title'
                className='block text-sm font-medium text-gray-700 mb-1.5'
              >
                Title
              </Label>
              <Input
                id='question-title'
                placeholder='e.g., Two Sum'
                maxLength={200}
                value={draft.title}
                onChange={(e) => {
                  const title = e.target.value;
                  setDraft((d) => ({ ...d, title }));
                  if (title.trim()) setTitleError(null);
                }}
                hasError={!!titleError}
              />
              {titleError && <p className='text-sm text-red-600 mt-1'>{titleError}</p>}
            </div>

            {context === 'assessment' && (
              <div className='w-28'>
                <Label
                  htmlFor='question-points'
                  className='block text-sm font-medium text-gray-700 mb-1.5'
                >
                  Points
                </Label>
                <Input
                  id='question-points'
                  type='number'
                  min={0}
                  max={10000}
                  value={draft.points}
                  onChange={(e) => {
                    const points = Math.max(0, Math.min(10000, Math.floor(Number(e.target.value))));
                    setDraft((d) => ({ ...d, points: Number.isFinite(points) ? points : 0 }));
                  }}
                />
              </div>
            )}
          </div>

          <div>
            <Label className='block text-sm font-medium text-gray-700 mb-1.5'>Description</Label>
            <div className='border border-gray-200 rounded-lg overflow-hidden bg-white'>
              <TipTapHeader
                editor={editor}
                onInsertImage={() => imageInputRef.current?.click()}
                isUploadingImage={isUploadingImage}
              />
              <EditorContent editor={editor} />
              <input
                ref={imageInputRef}
                type='file'
                accept='image/png,image/jpeg,image/gif,image/webp'
                multiple
                hidden
                onChange={(e) => {
                  insertImagesRef.current(imageFiles(e.target.files));
                  e.target.value = '';
                }}
              />
            </div>
          </div>

          <div>
            <Label
              htmlFor='question-reference-answer'
              className='block text-sm font-medium text-gray-700 mb-1.5'
            >
              Reference answer <span className='font-normal text-gray-400'>(optional)</span>
            </Label>
            <Textarea
              id='question-reference-answer'
              rows={4}
              placeholder='What a good answer covers. Shown to your team next to each candidate’s answer, never to candidates.'
              value={draft.referenceAnswer}
              onChange={(e) => {
                const referenceAnswer = e.target.value;
                setDraft((d) => ({ ...d, referenceAnswer }));
              }}
            />
          </div>
        </div>
      </section>

      {draft.kind === 'code' && (
        <>
          <Divider />

          {/* Function signature section */}
          <section>
            <div>
              <SmallHeader>Function signature</SmallHeader>
              <MutedText>
                Declare the function the candidate writes. We use this to generate per-language
                starter code and to type-check the test case args. Leave the name empty to give
                candidates a blank editor.
              </MutedText>
            </div>

            <div className='mt-4'>
              <SignatureEditor
                signature={draft.signature}
                onChange={setSignature}
                starterOverrides={draft.starterOverrides}
                onStarterOverridesChange={(starterOverrides) =>
                  setDraft((d) => ({ ...d, starterOverrides }))
                }
              />
              {signatureIsSet && (
                // biome-ignore lint/a11y/noLabelWithoutControl: label wraps a Radix Switch (custom control biome can't detect as an input)
                <label className='mt-3 flex items-start gap-3 cursor-pointer'>
                  <Switch
                    checked={draft.blankStarter}
                    onCheckedChange={(checked) =>
                      setDraft((d) => ({ ...d, blankStarter: !!checked }))
                    }
                    className='mt-0.5'
                  />
                  <span>
                    <span className='block text-sm font-medium text-gray-900'>
                      Start candidates from a blank editor
                    </span>
                    <MutedText>
                      They write <code>{draft.signature.functionName}</code> themselves instead of
                      getting the generated stub. Tests still call it, so we show them the
                      signature.
                    </MutedText>
                  </span>
                </label>
              )}
            </div>
          </section>

          <Divider />

          {/* Test cases section */}
          <section className='pb-12'>
            <div className='flex items-start justify-between gap-4'>
              <div>
                <SmallHeader>Test cases</SmallHeader>
                <MutedText>
                  We call your function with each test case's args and compare the return value to
                  the expected return. Hidden cases run on submit but stay invisible to candidates.
                </MutedText>
              </div>
              <Button
                type='button'
                variant='secondary'
                icon={RiAddLine}
                onClick={addTestCase}
                disabled={!signatureIsSet}
              >
                Add case
              </Button>
            </div>

            {casesToReview > 0 && (
              <div className='flex items-start gap-2 px-3 py-2 mt-4 rounded border border-red-200 bg-red-50 text-sm text-red-800'>
                <RiAlertLine className='size-4 mt-0.5 shrink-0' />
                <p>
                  The signature changed, so {pluralize(casesToReview, 'test case')} got default
                  values for the parts that changed. Open {casesToReview === 1 ? 'it' : 'each one'}{' '}
                  to set the right values.
                </p>
              </div>
            )}

            <div className='mt-4'>
              {draft.testCases.length === 0 ? (
                <MutedPlaceholder>
                  No test cases, so you'll score each answer by hand.
                  {signatureIsSet
                    ? ' Add one to grade answers automatically.'
                    : ' To grade automatically, give the function a name, then add test cases.'}
                </MutedPlaceholder>
              ) : (
                <div className='space-y-2'>
                  {draft.testCases.map((tc, i) => (
                    <TestCaseRow
                      key={tc.key}
                      index={i}
                      testCase={tc}
                      signature={draft.signature}
                      isExpanded={expandedKey === tc.key}
                      onExpand={() => setExpandedKey(tc.key)}
                      onCollapse={() => setExpandedKey(null)}
                      onDone={(values) => {
                        updateTestCase(tc.key, values);
                        setExpandedKey(null);
                      }}
                      onDelete={() => {
                        removeTestCase(tc.key);
                        if (expandedKey === tc.key) setExpandedKey(null);
                      }}
                    />
                  ))}
                </div>
              )}
            </div>
          </section>
        </>
      )}

      <Dialog open={reviewPromptOpen} onOpenChange={setReviewPromptOpen}>
        <DialogContent className='sm:max-w-md'>
          <DialogHeader>
            <DialogTitle>Save without checking the test cases?</DialogTitle>
            <DialogDescription>
              {pluralize(casesToReview, 'test case')} got default values when the signature changed,
              so the expected results are probably wrong.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant='secondary' onClick={() => setReviewPromptOpen(false)}>
              Check them first
            </Button>
            <Button
              onClick={() => {
                setReviewPromptOpen(false);
                save();
              }}
            >
              Save anyway
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDeleteDialog
        open={confirmWrittenOpen}
        onOpenChange={setConfirmWrittenOpen}
        onConfirm={() => {
          setConfirmWrittenOpen(false);
          setExpandedKey(null);
          setDraft((d) => ({ ...d, kind: 'written', testCases: [] }));
        }}
        title='Remove the test cases?'
        description={`Written answers are scored by hand, so this question's ${pluralize(draft.testCases.length, 'test case')} will be removed when you save.`}
        confirmLabel='Remove tests'
      />

      <ConfirmDeleteDialog
        open={blocker.status === 'blocked'}
        onOpenChange={(open) => !open && blocker.reset?.()}
        onConfirm={() => blocker.proceed?.()}
        title='Leave without saving?'
        description="Your changes to this question haven't been saved and will be lost."
        confirmLabel='Discard changes'
      />
    </div>
  );
};

// ===== Helpers =====

const pluralize = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

/**
 * Keeps a test case usable after a signature edit: args whose parameter kept
 * its position and type stay, everything else gets a default and the case is
 * flagged for review. Renaming a parameter or the function changes nothing.
 */
function fitToSignature(tc: DraftTestCase, prev: Signature, next: Signature): DraftTestCase {
  let changed = prev.parameters.length !== next.parameters.length;
  const args = next.parameters.map((p, i) => {
    if (prev.parameters[i]?.type === p.type && i < tc.args.length) return tc.args[i];
    changed = true;
    return defaultForType(p.type);
  });
  let expectedReturn = tc.expectedReturn;
  if (prev.returnType !== next.returnType) {
    expectedReturn = defaultForType(next.returnType);
    changed = true;
  }
  return changed ? { ...tc, args, expectedReturn, needsReview: true } : tc;
}

const UsageNotice = ({ context, usage }: { context: Context; usage: QuestionUsage }) => {
  // Inside an assessment the count includes the assessment being edited.
  const otherAssessments =
    context === 'assessment' ? usage.assessmentCount - 1 : usage.assessmentCount;

  const sharedText =
    otherAssessments <= 0
      ? null
      : context === 'assessment'
        ? `This question is also used in ${pluralize(otherAssessments, 'other assessment')}. Changes here apply to all of them and to your question library.`
        : `This question is used in ${pluralize(otherAssessments, 'assessment')}. Changes here apply to all of them.`;

  const candidatesText =
    usage.candidateCount > 0
      ? `${pluralize(usage.candidateCount, 'candidate')} already started an assessment with this question. Their results won't change. Edits only reach candidates who haven't started yet.`
      : null;

  if (!sharedText && !candidatesText) return null;

  return (
    <div className='flex items-start gap-2 px-3 py-2 mb-4 rounded border border-amber-200 bg-amber-50 text-sm text-amber-800'>
      <RiAlertLine className='size-4 mt-0.5 shrink-0' />
      <div className='space-y-1'>
        {sharedText && <p>{sharedText}</p>}
        {candidatesText && <p>{candidatesText}</p>}
      </div>
    </div>
  );
};

const MutedPlaceholder = ({ children }: { children: React.ReactNode }) => (
  <div className='px-4 py-6 rounded-lg border border-dashed border-gray-200 bg-gray-50 text-sm text-gray-500 text-center'>
    {children}
  </div>
);

// Sane defaults per type used when seeding a new test case.
function defaultForType(type: TypeString): unknown {
  if (type === 'string') return '';
  if (type === 'int' || type === 'float') return 0;
  if (type === 'bool') return false;
  if (type === 'null') return null;
  if (type === 'object') return {};
  if (type.startsWith('array<')) return [];
  return null;
}

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

const imageFiles = (files: FileList | null | undefined) =>
  Array.from(files ?? []).filter((f) => IMAGE_TYPES.includes(f.type));

const readAsDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
