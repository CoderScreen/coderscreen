import { DockviewReact } from 'dockview';
import { useEffect, useState } from 'react';
import { GuestRoomHeader } from '@/components/room/guest/GuestRoomHeader';
import { RoomFooter } from '@/components/room/RoomFooter';
import { RoomProvider, useRoomContext } from '@/contexts/RoomContext';
import { getGuest, hasJoinedRoom, rememberJoinedRoom, setGuest } from '@/lib/guest';
import { useCurrentRoomId } from '@/lib/params';
import { usePublicRoom } from '@/query/publicRoom.query';
import { getRandomColor } from '@/query/realtime/utils';
import {
  DOCKVIEW_PANEL_IDS,
  lightDockviewTheme,
  useDockviewComponents,
  useTabComponents,
} from '../Dockview';
import { GuestStartView } from './GuestStartView';
import { GuestSummaryView } from './GuestSummaryView';

export const GuestRoomView = () => {
  const roomId = useCurrentRoomId();
  const [guest] = useState(getGuest);
  const [hasJoined, setHasJoined] = useState(() => guest !== null && hasJoinedRoom(roomId));
  const { publicRoom, isLoading } = usePublicRoom();

  const handleJoinAsGuest = (name: string, email: string) => {
    setGuest({
      // Someone else may be using this browser now.
      id: guest?.name === name ? guest.id : crypto.randomUUID(),
      name,
      color: getRandomColor(name),
      email,
    });
    rememberJoinedRoom(roomId);
    setHasJoined(true);
  };

  // Show loading state while room data is being fetched
  if (isLoading) {
    return (
      <div className='min-h-screen w-full flex items-center justify-center bg-white px-4 py-16'>
        <div className='text-center'>
          <p className='text-gray-600'>Loading room...</p>
        </div>
      </div>
    );
  }

  // If room is completed, show summary view regardless of guest info
  if (publicRoom?.status === 'completed') {
    return <GuestSummaryView />;
  }

  // If room is not active, show start view with appropriate message or if they haven't joined this room yet, show the start view
  if (publicRoom?.status !== 'active' || !hasJoined) {
    return <GuestStartView guest={guest} onJoinAsGuest={handleJoinAsGuest} />;
  }

  // If they've joined and the room is active, show the room content
  return (
    <RoomProvider>
      <GuestRoomContent />
    </RoomProvider>
  );
};

const GuestRoomContent = () => {
  const [currentView, setCurrentView] = useState<'room' | 'summary'>('room');
  const { subscribeToStatus, currentStatus, dockviewApiRef } = useRoomContext();

  // Subscribe to live status changes
  useEffect(() => {
    const unsubscribe = subscribeToStatus((newStatus) => {
      console.log('Room status changed to:', newStatus);

      // Update view based on status change
      if (newStatus === 'completed') {
        setCurrentView('summary');
      } else if (newStatus === 'active') {
        setCurrentView('room');
      }
    });

    return unsubscribe;
  }, [subscribeToStatus]);

  const components = useDockviewComponents(true);
  const tabComponents = useTabComponents();

  // If status is completed, show summary view
  if (currentStatus === 'completed' || currentView === 'summary') {
    return <GuestSummaryView />;
  }

  // Show the room content
  return (
    <div className='h-screen w-screen flex flex-col'>
      <GuestRoomHeader />
      <div className='flex-1 min-h-0'>
        <DockviewReact
          theme={lightDockviewTheme}
          components={components}
          tabComponents={tabComponents}
          onReady={(event) => {
            const { api } = event;
            dockviewApiRef.current = api;

            // Add code editor panel
            api.addPanel({
              id: DOCKVIEW_PANEL_IDS.CODE_EDITOR,
              component: 'code-editor',
              title: 'Code Editor',
              tabComponent: 'tab',
            });

            // Add code-output panel (will be closed by useEffect for single-file languages)
            api.addPanel({
              id: DOCKVIEW_PANEL_IDS.CODE_OUTPUT,
              component: 'code-output',
              title: 'Code Output',
              tabComponent: 'tab',
              renderer: 'always',
              position: {
                direction: 'right',
                referencePanel: 'code-editor',
              },
            });

            api.addPanel({
              id: DOCKVIEW_PANEL_IDS.INSTRUCTIONS,
              component: 'instructions',
              title: 'Instructions',
              tabComponent: 'tab',
              inactive: true,
            });

            api.addPanel({
              id: DOCKVIEW_PANEL_IDS.WHITEBOARD,
              component: 'whiteboard',
              title: 'Whiteboard',
              tabComponent: 'tab',
              inactive: true,
            });

            api.addPanel({
              id: DOCKVIEW_PANEL_IDS.TERMINAL,
              component: 'terminal',
              title: 'Terminal',
              tabComponent: 'tab',
              position: {
                direction: 'below',
                referencePanel: DOCKVIEW_PANEL_IDS.CODE_OUTPUT,
              },
            });

            api.addPanel({
              id: DOCKVIEW_PANEL_IDS.AI_CHAT,
              component: 'ai-chat',
              title: 'AI Chat',
              tabComponent: 'tab',
              inactive: true,
            });
          }}
        />
      </div>
      <RoomFooter />
    </div>
  );
};
