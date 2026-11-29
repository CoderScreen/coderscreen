import { RoomSchema } from '@coderscreen/api/schema/room';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useCurrentRoomId } from '@/lib/params';
import { apiClient } from './client';
import { throwApiError } from './error.query';

export const usePublicRoom = () => {
  const currentRoomId = useCurrentRoomId();
  const query = useQuery({
    queryKey: ['rooms', 'public', currentRoomId],
    queryFn: async () => {
      const response = await apiClient.rooms[':roomId'].public.$get({
        param: { roomId: currentRoomId },
      });
      if (!response.ok) {
        await throwApiError(response);
      }
      return response.json();
    },
    meta: {
      ERROR_MESSAGE: "Couldn't load this interview",
    },
  });

  return {
    publicRoom: query.data,
    ...query,
  };
};

export const useRunRoomCode = () => {
  const currentRoomId = useCurrentRoomId();
  const mutation = useMutation({
    mutationFn: async ({ language }: { language: RoomSchema['language'] }) => {
      const response = await apiClient.rooms[':roomId'].public.run.$post({
        param: { roomId: currentRoomId },
        json: { language },
      });
      if (!response.ok) {
        await throwApiError(response);
      }
      return response.json();
    },
    meta: {
      ERROR_MESSAGE: "Couldn't run code",
    },
  });
  return { runRoomCode: mutation.mutateAsync, ...mutation };
};

export const useStopRoomCode = () => {
  const currentRoomId = useCurrentRoomId();
  const mutation = useMutation({
    mutationFn: async () => {
      const response = await apiClient.rooms[':roomId'].public.stop.$post({
        param: { roomId: currentRoomId },
      });
      if (!response.ok) {
        await throwApiError(response);
      }
    },
    meta: {
      ERROR_MESSAGE: "Couldn't stop the running code",
    },
  });
  return { stopRoomCode: mutation.mutateAsync, ...mutation };
};
