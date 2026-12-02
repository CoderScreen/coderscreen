import { EditorContent, useEditor } from '@tiptap/react';
import { useEffect } from 'react';
import { questionDescriptionExtensions } from '@/components/questions/descriptionExtensions';
import { tiptapContentClass } from '@/components/room/tiptap/editorStyles';

interface QuestionPanelProps {
  question: {
    id: string;
    title: string;
    description: Record<string, unknown>;
  };
  questionIndex?: number;
  /** Shown when the candidate starts blank but tests call a specific function. */
  signatureHint?: string;
}

export const QuestionPanel = ({ question, questionIndex, signatureHint }: QuestionPanelProps) => {
  const editor = useEditor({
    extensions: questionDescriptionExtensions,
    content: question.description ?? { type: 'doc', content: [{ type: 'paragraph' }] },
    editable: false,
    editorProps: {
      attributes: {
        class: tiptapContentClass('p-4'),
      },
    },
  });

  // Update editor content when question changes
  useEffect(() => {
    if (editor && question.description) {
      editor.commands.setContent(question.description);
    }
  }, [editor, question.description]);

  return (
    <div className='h-full overflow-y-auto'>
      <div className='px-4 pt-4'>
        <h1 className='text-lg font-semibold text-gray-900'>
          {questionIndex !== undefined ? `${questionIndex + 1}. ` : ''}
          {question.title}
        </h1>
        {signatureHint && (
          <p className='mt-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900'>
            Write this function: <code className='font-mono'>{signatureHint}</code>
          </p>
        )}
      </div>
      <EditorContent editor={editor} />
    </div>
  );
};
