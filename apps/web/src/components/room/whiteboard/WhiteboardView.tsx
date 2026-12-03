import { Excalidraw } from '@excalidraw/excalidraw';
import type { ExcalidrawImperativeAPI, UIOptions } from '@excalidraw/excalidraw/types';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRoomContext } from '@/contexts/RoomContext';
import { getGuest } from '@/lib/guest';
import { useSession } from '@/query/auth.query';
import { getRandomColor } from '@/query/realtime/utils';
import { ExcalidrawBinding, getWhiteboardMap, type WhiteboardUser } from './excalidrawBinding';
import '@excalidraw/excalidraw/index.css';

// Images are off: drawings live in the room's Yjs document, which is saved as
// one Durable Object value capped at 2 MiB, and a single pasted screenshot
// could fill it.
const UI_OPTIONS: Partial<UIOptions> = {
  tools: { image: false },
  canvasActions: {
    loadScene: false,
    saveToActiveFile: false,
    toggleTheme: false,
  },
};

const useWhiteboardUser = (): WhiteboardUser => {
  const { user } = useSession();
  return useMemo(() => {
    if (user) return { name: user.name ?? 'Anonymous', color: getRandomColor(user.id) };
    const guest = getGuest();
    if (guest) return { name: guest.name, color: guest.color };
    return { name: 'Anonymous', color: getRandomColor() };
  }, [user]);
};

export const WhiteboardView = () => {
  const { provider, isReadOnly } = useRoomContext();
  const user = useWhiteboardUser();
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);
  const bindingRef = useRef<ExcalidrawBinding | null>(null);

  useEffect(() => {
    if (!api) return;
    const binding = new ExcalidrawBinding(
      api,
      getWhiteboardMap(provider.doc),
      provider.awareness,
      user
    );
    bindingRef.current = binding;
    return () => {
      binding.destroy();
      bindingRef.current = null;
    };
  }, [api, provider, user]);

  return (
    <div className='h-full w-full'>
      <Excalidraw
        excalidrawAPI={setApi}
        isCollaborating
        viewModeEnabled={isReadOnly}
        UIOptions={UI_OPTIONS}
        validateEmbeddable={false}
        onPointerUpdate={(payload) => bindingRef.current?.onPointerUpdate(payload)}
      />
    </div>
  );
};

export default WhiteboardView;
