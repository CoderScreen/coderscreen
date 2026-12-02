import { Button } from '@coderscreen/ui/button';
import { Input } from '@coderscreen/ui/input';
import { MutedText } from '@coderscreen/ui/typography';
import { RiAddLine, RiCheckLine, RiEyeOffLine } from '@remixicon/react';
import { EditorContent, useEditor } from '@tiptap/react';
import { useEffect, useMemo, useState } from 'react';
import { questionDescriptionExtensions } from '@/components/questions/descriptionExtensions';
import { tiptapContentClass } from '@/components/room/tiptap/editorStyles';
import { cx } from '@/lib/utils';
import { type QuestionTemplate, useQuestionTemplates } from '@/query/questionLibrary.query';

interface TemplatePickerProps {
  actionLabel: string;
  onUse: (template: QuestionTemplate) => Promise<unknown>;
}

const summaryOf = (t: QuestionTemplate) => {
  if (t.kind === 'written') return 'Written answer';
  if (t.testCaseCount === 0) return 'Code · graded by hand';
  return `${t.functionName}(${t.parameters.map((p) => p.name).join(', ')}) · ${t.testCaseCount} tests`;
};

const formatCall = (functionName: string, args: unknown[]) =>
  `${functionName}(${args.map((a) => JSON.stringify(a)).join(', ')})`;

export const TemplatePicker = ({ actionLabel, onUse }: TemplatePickerProps) => {
  const { templates, isLoading } = useQuestionTemplates();
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [usingId, setUsingId] = useState<string | null>(null);
  const [usedIds, setUsedIds] = useState<Set<string>>(new Set());

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const all = templates ?? [];
    return term ? all.filter((t) => t.title.toLowerCase().includes(term)) : all;
  }, [templates, search]);

  const selected = filtered.find((t) => t.id === selectedId) ?? filtered[0] ?? null;

  const handleUse = async (template: QuestionTemplate) => {
    setUsingId(template.id);
    try {
      await onUse(template);
      setUsedIds((prev) => new Set(prev).add(template.id));
    } catch {
      // The mutation already showed what went wrong.
    } finally {
      setUsingId(null);
    }
  };

  if (isLoading) {
    return <MutedText className='py-12 text-center'>Loading templates...</MutedText>;
  }

  if (!templates?.length) {
    return <MutedText className='py-12 text-center'>No templates are available yet.</MutedText>;
  }

  return (
    <div className='grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] h-[60vh] border border-gray-200 rounded-md overflow-hidden'>
      <div className='flex flex-col border-r border-gray-200 min-h-0'>
        <div className='p-2 border-b border-gray-200'>
          <Input
            type='search'
            placeholder='Search templates'
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <ul className='overflow-y-auto flex-1'>
          {filtered.length === 0 ? (
            <li className='p-4'>
              <MutedText>No templates match “{search}”.</MutedText>
            </li>
          ) : (
            filtered.map((t) => (
              <li key={t.id}>
                <button
                  type='button'
                  onClick={() => setSelectedId(t.id)}
                  className={cx(
                    'w-full text-left px-3 py-2.5 border-b border-gray-100 hover:bg-gray-50',
                    selected?.id === t.id && 'bg-blue-50 hover:bg-blue-50'
                  )}
                >
                  <div className='flex items-center justify-between gap-2'>
                    <span className='text-sm font-medium text-gray-900 truncate'>{t.title}</span>
                    {usedIds.has(t.id) && (
                      <RiCheckLine className='size-4 shrink-0 text-green-600' />
                    )}
                  </div>
                  <div className='text-sm text-gray-500 truncate'>{summaryOf(t)}</div>
                </button>
              </li>
            ))
          )}
        </ul>
      </div>

      {selected && (
        <div className='flex flex-col min-h-0'>
          <div className='flex-1 overflow-y-auto'>
            <h2 className='px-4 pt-4 text-lg font-semibold text-gray-900'>{selected.title}</h2>
            <TemplateDescription description={selected.description} />
            {selected.testCaseCount === 0 ? (
              <p className='px-4 pb-4 text-sm text-gray-500'>
                No tests: you score each answer by hand.
              </p>
            ) : (
              <div className='px-4 pb-4'>
                <h3 className='text-sm font-semibold text-gray-900 mb-2'>Example tests</h3>
                <ul className='space-y-1.5'>
                  {selected.exampleTestCases.map((tc, i) => (
                    <li
                      // biome-ignore lint/suspicious/noArrayIndexKey: examples have no id and never reorder
                      key={i}
                      className='font-mono text-sm bg-gray-50 border border-gray-200 rounded px-2 py-1.5 break-all'
                    >
                      {formatCall(selected.functionName, tc.args)} →{' '}
                      {JSON.stringify(tc.expectedReturn)}
                    </li>
                  ))}
                </ul>
                {selected.hiddenTestCaseCount > 0 && (
                  <p className='flex items-center gap-1.5 mt-2 text-sm text-gray-500'>
                    <RiEyeOffLine className='size-4' />
                    Plus {selected.hiddenTestCaseCount} hidden test
                    {selected.hiddenTestCaseCount === 1 ? '' : 's'} that candidates don't see.
                  </p>
                )}
              </div>
            )}
          </div>
          <div className='flex items-center justify-between gap-3 border-t border-gray-200 p-3'>
            <MutedText>You get your own copy to edit.</MutedText>
            {usedIds.has(selected.id) ? (
              <Button variant='secondary' icon={RiCheckLine} disabled>
                Added
              </Button>
            ) : (
              <Button
                icon={RiAddLine}
                isLoading={usingId === selected.id}
                disabled={usingId !== null}
                onClick={() => handleUse(selected)}
              >
                {actionLabel}
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

// Read-only, rendered the way candidates will see it.
const TemplateDescription = ({ description }: { description: Record<string, unknown> }) => {
  const editor = useEditor({
    extensions: questionDescriptionExtensions,
    content: description,
    editable: false,
    editorProps: { attributes: { class: tiptapContentClass('px-4 py-3') } },
  });

  useEffect(() => {
    editor?.commands.setContent(description);
  }, [editor, description]);

  return <EditorContent editor={editor} />;
};
