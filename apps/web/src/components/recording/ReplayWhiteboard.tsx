import { CaptureUpdateAction, Excalidraw } from '@excalidraw/excalidraw';
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import { useEffect, useMemo, useRef, useState } from 'react';
import type * as Y from 'yjs';
import { getWhiteboardMap, isSyncable } from '@/components/room/whiteboard/excalidrawBinding';
import '@excalidraw/excalidraw/index.css';

const readElements = (doc: Y.Doc): ExcalidrawElement[] =>
  [...getWhiteboardMap(doc).entries()]
    .filter(([id, element]) => isSyncable(element, id) && !element.isDeleted)
    // Excalidraw changes elements in place; the document keeps its own.
    .map(([, element]) => ({ ...element }))
    .sort((a, b) => String(a.index ?? '').localeCompare(String(b.index ?? '')));

/** The whiteboard at one moment of a recording. */
const ReplayWhiteboard = ({ doc, version }: { doc: Y.Doc; version: number }) => {
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);
  // Excalidraw replaces the scene once when it finishes loading.
  const [isReady, setIsReady] = useState(false);
  const hasFitted = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the document changes in place
  const elements = useMemo(() => readElements(doc), [doc, version]);
  const signature = elements.map((el) => `${el.id}:${el.version}:${el.versionNonce}`).join();

  // biome-ignore lint/correctness/useExhaustiveDependencies: the signature says when elements differ
  useEffect(() => {
    if (!api || !isReady) return;
    api.updateScene({ elements, captureUpdate: CaptureUpdateAction.NEVER });
    if (elements.length > 0 && !hasFitted.current) {
      hasFitted.current = true;
      api.scrollToContent(elements, { fitToContent: true });
    }
  }, [api, isReady, signature]);

  return (
    // Nothing in its menus is any use here.
    <div className='relative h-full [&_.layer-ui\_\_wrapper]:hidden! [&_.App-bottom-bar]:hidden!'>
      <Excalidraw
        excalidrawAPI={setApi}
        onChange={() => setIsReady(true)}
        viewModeEnabled
        validateEmbeddable={false}
        UIOptions={{
          canvasActions: { loadScene: false, saveToActiveFile: false, toggleTheme: false },
        }}
      />
      {elements.length === 0 && (
        <p className='absolute inset-x-0 top-0 z-10 p-4 text-sm text-gray-500'>
          Nothing has been drawn yet.
        </p>
      )}
    </div>
  );
};

export default ReplayWhiteboard;
