import { useMutation } from '@tanstack/react-query';
import { apiClient } from '@/query/client';
import { throwApiError } from '@/query/error.query';

export const useUploadLogo = () => {
  const mutation = useMutation({
    mutationFn: async (base64: string) => {
      const response = await apiClient.assets.logo.$put({
        json: {
          data: base64,
        },
      });

      if (!response.ok) {
        throw new Error('Failed to upload logo');
      }

      return await response.json();
    },
  });

  return {
    uploadLogo: mutation.mutateAsync,
    isLoading: mutation.isPending,
    ...mutation,
  };
};

export const useUploadQuestionImage = () => {
  const mutation = useMutation({
    mutationFn: async (dataUrl: string) => {
      const response = await apiClient.assets.image.$put({ json: { data: dataUrl } });
      if (!response.ok) {
        await throwApiError(response);
      }
      return (await response.json()) as { url: string };
    },
    meta: {
      ERROR_MESSAGE: "Couldn't upload the image",
    },
  });

  return {
    uploadImage: mutation.mutateAsync,
    isUploading: mutation.isPending,
  };
};
