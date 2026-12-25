import type {
  ChangeLanguageSchema,
  RunTestsSchema,
  SaveCodeSchema,
} from '@coderscreen/api/schema/assessment';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from './client';

export const useCandidateAssessment = (subId: string, token: string) => {
  const query = useQuery({
    queryKey: ['candidate-assessment', subId, token],
    queryFn: async () => {
      const response = await apiClient.assessments[':subId'].take.$get({
        param: { subId },
        query: { token },
      });
      if (!response.ok) {
        const error = await response.json();
        throw error;
      }
      return response.json();
    },
    enabled: !!subId && !!token,
    retry: false,
    meta: {
      // The take page renders its own invalid-link state.
      SKIP_ERROR_TOAST: true,
    },
  });

  return {
    ...query,
    data: query.data,
  };
};

export const useStartAssessment = (subId: string, token: string) => {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async ({ selectedLanguage }: { selectedLanguage?: string }) => {
      const response = await apiClient.assessments[':subId'].take.start.$post({
        param: { subId },
        query: { token },
        // The start page says that starting means agreeing to this.
        json: { selectedLanguage, agreedToRecording: true } as any,
      });
      if (!response.ok) {
        const error = await response.json();
        throw error;
      }
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['candidate-assessment', subId, token] });
    },
    meta: {
      ERROR_MESSAGE: 'Failed to start assessment',
    },
  });

  return {
    startAssessment: mutation.mutateAsync,
    isLoading: mutation.isPending,
    ...mutation,
  };
};

export const useSaveCode = (subId: string, token: string) => {
  const mutation = useMutation({
    mutationFn: async ({ questionId, code }: SaveCodeSchema) => {
      const response = await apiClient.assessments[':subId'].take.save.$post({
        param: { subId },
        query: { token },
        json: { questionId, code },
      });
      if (!response.ok) {
        const error = await response.json();
        throw error;
      }
      return response.json();
    },
    // The header shows whether the draft is saved, and failed saves retry.
    meta: { SKIP_ERROR_TOAST: true },
  });

  return {
    saveCode: mutation.mutateAsync,
    isSaving: mutation.isPending,
    ...mutation,
  };
};

export const useRunTests = (subId: string, token: string) => {
  const mutation = useMutation({
    mutationFn: async ({ questionId, code }: RunTestsSchema) => {
      const response = await apiClient.assessments[':subId'].take.run.$post({
        param: { subId },
        query: { token },
        json: { questionId, code },
      });
      if (!response.ok) {
        const error = await response.json();
        throw error;
      }
      return response.json();
    },
    meta: {
      ERROR_MESSAGE: 'Failed to run tests',
    },
  });

  return {
    runTests: mutation.mutateAsync,
    isRunning: mutation.isPending,
    ...mutation,
  };
};

export const useChangeLanguage = (subId: string, token: string) => {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async ({ selectedLanguage }: ChangeLanguageSchema) => {
      const response = await apiClient.assessments[':subId'].take.language.$post({
        param: { subId },
        query: { token },
        json: { selectedLanguage },
      });
      if (!response.ok) {
        const error = await response.json();
        throw error;
      }
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['candidate-assessment', subId, token] });
    },
    meta: {
      ERROR_MESSAGE: 'Failed to change language',
    },
  });

  return {
    changeLanguage: mutation.mutateAsync,
    isChangingLanguage: mutation.isPending,
    ...mutation,
  };
};

/**
 * `silent` drops the toasts. Used by the timer's auto-submit on expiry, where a
 * 400 ("Assessment has expired") is the expected outcome of racing the server's
 * own expiry check and shouldn't be shown to the candidate as a failure.
 */
export const useSubmitAssessment = (
  subId: string,
  token: string,
  options?: { silent?: boolean }
) => {
  const queryClient = useQueryClient();
  const silent = options?.silent ?? false;

  const mutation = useMutation({
    mutationFn: async () => {
      const response = await apiClient.assessments[':subId'].take.submit.$post({
        param: { subId },
        query: { token },
      });
      if (!response.ok) {
        const error = await response.json();
        throw error;
      }
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['candidate-assessment', subId, token] });
    },
    meta: silent
      ? {}
      : {
          SUCCESS_MESSAGE: 'Assessment submitted',
          ERROR_MESSAGE: 'Failed to submit assessment',
        },
  });

  return {
    submitAssessment: mutation.mutateAsync,
    isSubmitting: mutation.isPending,
    ...mutation,
  };
};

export const useSubmitCode = (subId: string, token: string) => {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async ({ questionId, code }: RunTestsSchema) => {
      const response = await apiClient.assessments[':subId'].take['submit-code'].$post({
        param: { subId },
        query: { token },
        json: { questionId, code },
      });
      if (!response.ok) {
        const error = await response.json();
        throw error;
      }
      return response.json();
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: ['submission-history', subId, variables.questionId],
      });
      queryClient.invalidateQueries({
        queryKey: ['candidate-assessment', subId, token],
      });
    },
    meta: {
      SUCCESS_MESSAGE: 'Code submitted',
      ERROR_MESSAGE: 'Failed to submit code',
    },
  });

  return {
    submitCode: mutation.mutateAsync,
    isSubmitting: mutation.isPending,
    ...mutation,
  };
};

export const useSubmissionHistory = (subId: string, token: string, questionId: string) => {
  const query = useQuery({
    queryKey: ['submission-history', subId, questionId],
    queryFn: async () => {
      const response = await apiClient.assessments[':subId'].take.questions[
        ':questionId'
      ].history.$get({
        param: { subId, questionId },
        query: { token },
      });
      if (!response.ok) {
        const error = await response.json();
        throw error;
      }
      return response.json();
    },
    enabled: !!subId && !!token && !!questionId,
  });

  return {
    history: (query.data ?? []) as Array<{
      id: string;
      createdAt: string;
      code: string;
      score: number | null;
      maxScore: number | null;
    }>,
    ...query,
  };
};
