import type { RecordingIndex, StreamMeta } from '@coderscreen/recording';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { loadRecording } from '@/lib/recording/segments';
import { apiClient } from './client';

/** Ids of the rooms that can be played back. */
export const useRecordedRooms = () =>
  useQuery({
    queryKey: ['rooms', 'recorded'],
    queryFn: async () => {
      const response = await apiClient.rooms.recorded.$get();
      if (!response.ok) throw new Error('Failed to load recordings');
      return new Set(await response.json());
    },
    // The list of interviews works without it.
    meta: { SKIP_ERROR_TOAST: true },
  });

export const useRoomRecording = (roomId: string) =>
  useQuery({
    queryKey: ['rooms', roomId, 'recording'],
    queryFn: async () => {
      const response = await apiClient.rooms[':id'].recording.$get({ param: { id: roomId } });
      if (!response.ok) throw new Error('Failed to load the recording');
      return response.json();
    },
    // Until there's something to play.
    refetchInterval: ({ state: { data } }) => (data && !data.index ? 5000 : false),
    meta: { SKIP_ERROR_TOAST: true },
  });

interface PlayableRecording {
  id: string;
  finalizedAt: string | null;
  streams: StreamMeta[];
  index: RecordingIndex | null;
}

/** Everything in a recording, with how far the download is (0 to 1). */
export const useRecordingSegments = (recording: PlayableRecording | null) => {
  const [progress, setProgress] = useState(0);
  const query = useQuery({
    queryKey: ['recordings', recording?.id, recording?.finalizedAt],
    queryFn: () =>
      loadRecording(recording?.id ?? '', recording?.streams ?? [], {
        onProgress: (done, total) => setProgress(done / total),
      }),
    enabled: recording !== null,
    // A finished recording doesn't change.
    staleTime: Number.POSITIVE_INFINITY,
    meta: { SKIP_ERROR_TOAST: true },
  });
  return { ...query, progress };
};
