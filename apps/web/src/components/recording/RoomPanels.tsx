import { Tabs, TabsContent, TabsList, TabsTrigger } from '@coderscreen/ui/tabs';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { lazy, memo, Suspense, useEffect, useMemo } from 'react';
import { Markdown } from '@/components/room/ai-chat/Markdown';
import { isLanguageMultiFile } from '@/components/room/editor/lib/utils';
import { ExecOutputText } from '@/components/room/output/ExecOutputText';
import { tiptapContentClass } from '@/components/room/tiptap/editorStyles';
import {
  type RoomMoment,
  readChat,
  readInstructions,
  readLanguage,
  readOutput,
} from '@/lib/recording/roomReplay';
import { cx } from '@/lib/utils';

const ReplayWhiteboard = lazy(() => import('./ReplayWhiteboard'));

type PanelProps = Pick<RoomMoment, 'doc' | 'version'>;

const Empty = ({ children }: { children: string }) => (
  <p className='p-4 text-sm text-gray-500'>{children}</p>
);

const OutputPanel = ({ doc, version }: PanelProps) => {
  // biome-ignore lint/correctness/useExhaustiveDependencies: the document changes in place
  const output = useMemo(() => readOutput(doc), [doc, version]);
  if (output) return <ExecOutputText result={output} />;
  return (
    <Empty>
      {isLanguageMultiFile(readLanguage(doc) as never)
        ? "The live preview isn't part of the recording."
        : "The code hasn't been run yet."}
    </Empty>
  );
};

const ChatPanel = ({ doc, version }: PanelProps) => {
  // biome-ignore lint/correctness/useExhaustiveDependencies: the document changes in place
  const messages = useMemo(() => readChat(doc), [doc, version]);
  if (messages.length === 0) return <Empty>Nobody has asked the AI anything yet.</Empty>;
  return (
    <div className='space-y-3 p-4' data-ph-mask>
      {messages.map((message) => (
        <div
          key={message.id}
          className={cx(
            'rounded-lg border px-4 py-2 text-sm',
            message.role === 'user' ? 'ml-8 border-blue-200 bg-blue-50' : 'mr-8 bg-slate-50'
          )}
        >
          <Markdown message={message} />
        </div>
      ))}
    </div>
  );
};

const InstructionsPanel = ({ doc, version }: PanelProps) => {
  // biome-ignore lint/correctness/useExhaustiveDependencies: the document changes in place
  const content = useMemo(() => JSON.stringify(readInstructions(doc)), [doc, version]);
  const editor = useEditor({
    extensions: [StarterKit],
    editable: false,
    editorProps: { attributes: { class: tiptapContentClass('p-4') } },
  });
  useEffect(() => {
    editor?.commands.setContent(JSON.parse(content));
  }, [editor, content]);
  if (JSON.parse(content).content.length === 0)
    return <Empty>There are no instructions yet.</Empty>;
  return <EditorContent editor={editor} />;
};

/** The rest of the room at this moment. */
export const RoomPanels = memo(({ doc, version }: PanelProps) => {
  const panels = [
    { id: 'output', label: 'Output', content: <OutputPanel doc={doc} version={version} /> },
    { id: 'chat', label: 'AI chat', content: <ChatPanel doc={doc} version={version} /> },
    {
      id: 'instructions',
      label: 'Instructions',
      content: <InstructionsPanel doc={doc} version={version} />,
    },
    {
      id: 'whiteboard',
      label: 'Whiteboard',
      content: (
        <Suspense fallback={<Empty>Loading the whiteboard...</Empty>}>
          <ReplayWhiteboard doc={doc} version={version} />
        </Suspense>
      ),
    },
  ];
  return (
    <Tabs defaultValue='output' className='flex h-full flex-col'>
      <TabsList className='shrink-0 pt-3'>
        {panels.map(({ id, label }) => (
          <TabsTrigger key={id} value={id}>
            {label}
          </TabsTrigger>
        ))}
      </TabsList>
      {panels.map(({ id, content }) => (
        <TabsContent key={id} value={id} className='min-h-0 flex-1 overflow-auto'>
          {content}
        </TabsContent>
      ))}
    </Tabs>
  );
});
