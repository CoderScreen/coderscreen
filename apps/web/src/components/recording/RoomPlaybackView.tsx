import { Button } from '@coderscreen/ui/button';
import { SmallHeader } from '@coderscreen/ui/heading';
import { ProgressBar } from '@coderscreen/ui/progressbar';
import { RiArrowLeftLine } from '@remixicon/react';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useEffect } from 'react';
import { LanguageIcon } from '@/components/common/LanguageIcon';
import { formatDatetime } from '@/lib/dateUtils';
import { useCurrentRoomId } from '@/lib/params';
import { capture } from '@/lib/posthog';
import { formatSlug } from '@/lib/slug';
import { useRecordingSegments, useRoomRecording } from '@/query/recording.query';
import { useRoom } from '@/query/room.query';
import { RoomPlayer } from './RoomPlayer';

const Message = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className='flex flex-1 items-center justify-center bg-gray-100 p-4'>
    <div className='max-w-md space-y-2 text-center'>
      <SmallHeader>{title}</SmallHeader>
      <div className='text-sm text-gray-600'>{children}</div>
    </div>
  </div>
);

const PlaybackBody = ({ roomId }: { roomId: string }) => {
  const { data: recording, isError, isPending } = useRoomRecording(roomId);
  const playable =
    recording?.index && recording.streams.length > 0 && recording.status !== 'failed'
      ? recording
      : null;
  const segments = useRecordingSegments(playable);

  const recordingId = segments.data ? playable?.id : undefined;
  useEffect(() => {
    if (recordingId) capture('recording_opened', { recordingId, kind: 'interview' });
  }, [recordingId]);

  if (isError || segments.isError) {
    return (
      <Message title="The playback couldn't be loaded">
        Check your connection and reload the page. If it keeps happening, let us know.
      </Message>
    );
  }
  if (!isPending && !recording) {
    return (
      <Message title='No playback for this interview'>
        Interviews are recorded since December 25, 2026. This one ended before that, or nobody
        joined it.
      </Message>
    );
  }
  if (recording?.status === 'failed') {
    return (
      <Message title="This interview's recording didn't work out">
        We've been told about it. The final code is still in the interview room.
      </Message>
    );
  }
  if (recording && !playable) {
    return (
      <Message title='The playback is on its way'>
        It's ready a few seconds after the interview ends, or two hours after everyone has left.
        This page updates by itself.
      </Message>
    );
  }
  if (!playable?.index || !segments.data) {
    return (
      <div className='flex flex-1 items-center justify-center bg-gray-100'>
        <ProgressBar value={segments.progress * 100} className='w-64' />
      </div>
    );
  }
  return (
    <>
      {recording?.status === 'incomplete' && (
        <p className='border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-sm text-amber-800'>
          Part of this interview wasn't recorded, so some of what happened may be missing.
        </p>
      )}
      <RoomPlayer recording={segments.data} moments={playable.index.markers} />
    </>
  );
};

/** The page for watching an interview back. */
export const RoomPlaybackView = () => {
  const roomId = useCurrentRoomId();
  const { room } = useRoom();

  return (
    <div className='flex h-screen w-screen flex-col'>
      <header className='flex items-center justify-between gap-4 border-b bg-white p-4'>
        <div className='flex min-w-0 items-center gap-3'>
          <Link to='/rooms'>
            <Button variant='icon' icon={RiArrowLeftLine} aria-label='Back to interviews' />
          </Link>
          <span className='truncate text-lg'>{room?.title}</span>
          {room && (
            <span className='flex shrink-0 items-center gap-1.5 text-sm text-gray-500'>
              <LanguageIcon language={room.language} />
              {formatSlug(room.language)}
              <span className='ml-2'>{formatDatetime(room.createdAt)}</span>
            </span>
          )}
        </div>
        <Link to='/room/$roomId' params={{ roomId }}>
          <Button variant='secondary'>Open the room</Button>
        </Link>
      </header>
      <PlaybackBody roomId={roomId} />
    </div>
  );
};
