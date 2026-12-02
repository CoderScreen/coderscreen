import type {
  BulkInviteSchema,
  CreateAssessmentSchema,
  CreateCandidateSchema,
  CreateQuestionSchema,
  CreateTestCaseSchema,
  GradeSubmissionSchema,
  UpdateAssessmentSchema,
  UpdateQuestionSchema,
  UpdateTestCaseSchema,
} from '@coderscreen/api/schema/assessment';
import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { throwApiError } from '@/query/error.query';
import { apiClient } from './client';

// Surgically update the cached assessment(s) for `assessmentId` without a
// refetch. `useAssessment` caches under `['assessments', id, { ...pagination }]`,
// so we match every pagination variant by predicate and rewrite its `questions`
// array. This keeps test-case edits from re-pulling the entire assessment
// (all questions + all test cases) on every keystroke-level save.
// biome-ignore lint/suspicious/noExplicitAny: cache payloads are loosely typed here (see useAssessment)
type CachedQuestion = any;
// Minimal shape of a test case as we manipulate it in the cache. The RPC client
// infers these mutation responses imprecisely (the resolved type collapses to
// `never` for the PATCH endpoint), so we pin the fields the cache operations
// actually read.
type CachedTestCase = { id: string; position: number };
const patchAssessmentQuestions = (
  queryClient: QueryClient,
  assessmentId: string,
  updater: (questions: CachedQuestion[]) => CachedQuestion[]
) => {
  queryClient.setQueriesData(
    {
      predicate: (query) =>
        Array.isArray(query.queryKey) &&
        query.queryKey[0] === 'assessments' &&
        query.queryKey[1] === assessmentId,
    },
    // biome-ignore lint/suspicious/noExplicitAny: cache payloads are loosely typed here
    (old: any) => {
      if (!old || !Array.isArray(old.questions)) return old;
      return { ...old, questions: updater(old.questions) };
    }
  );
};

// ============================================================
// Assessments
// ============================================================

export const useAssessments = (page = 1, limit = 20) => {
  const query = useQuery({
    queryKey: ['assessments', { page, limit }],
    queryFn: async () => {
      const response = await apiClient.assessments.$get({
        query: { page: String(page), limit: String(limit) },
      } as any);
      if (!response.ok) {
        throw new Error('Failed to fetch assessments');
      }
      return response.json() as Promise<{
        data: any[];
        pagination: { page: number; limit: number; totalCount: number; totalPages: number };
      }>;
    },
    meta: {
      ERROR_MESSAGE: 'Failed to fetch assessments',
    },
  });

  return {
    assessments: query.data?.data,
    pagination: query.data?.pagination,
    ...query,
  };
};

export const useAssessment = (id: string, questionsPage?: number, questionsLimit?: number) => {
  const query = useQuery({
    queryKey: ['assessments', id, { questionsPage, questionsLimit }],
    queryFn: async () => {
      const queryParams: Record<string, string> = {};
      if (questionsPage) queryParams.page = String(questionsPage);
      if (questionsLimit) queryParams.limit = String(questionsLimit);

      const response = await apiClient.assessments[':id'].$get({
        param: { id },
        ...(Object.keys(queryParams).length > 0 ? { query: queryParams } : {}),
      } as any);
      if (!response.ok) {
        throw new Error('Failed to fetch assessment');
      }
      return response.json();
    },
    enabled: !!id,
    meta: {
      ERROR_MESSAGE: 'Failed to fetch assessment',
    },
  });

  return {
    assessment: query.data,
    ...query,
  };
};

export const useCreateAssessment = () => {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async (data: CreateAssessmentSchema) => {
      const response = await apiClient.assessments.$post({
        json: data,
      });
      if (!response.ok) {
        await throwApiError(response);
      }
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['assessments'] });
    },
    meta: {
      SUCCESS_MESSAGE: 'Assessment created',
      ERROR_MESSAGE: 'Failed to create assessment',
    },
  });

  return {
    createAssessment: mutation.mutateAsync,
    isLoading: mutation.isPending,
    ...mutation,
  };
};

export const useUpdateAssessment = () => {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: UpdateAssessmentSchema }) => {
      const response = await apiClient.assessments[':id'].$patch({
        param: { id },
        json: data,
      });
      if (!response.ok) {
        await throwApiError(response);
      }
      return response.json();
    },
    onSuccess: (_data, { id }) => {
      queryClient.invalidateQueries({ queryKey: ['assessments', id] });
      queryClient.invalidateQueries({ queryKey: ['assessments'] });
    },
    meta: {
      SUCCESS_MESSAGE: 'Assessment updated',
      ERROR_MESSAGE: 'Failed to update assessment',
    },
  });

  return {
    updateAssessment: mutation.mutateAsync,
    isLoading: mutation.isPending,
    ...mutation,
  };
};

export const useDeleteAssessment = () => {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async (id: string) => {
      const response = await apiClient.assessments[':id'].$delete({
        param: { id },
      });
      if (!response.ok) {
        await throwApiError(response);
      }
      return response.json();
    },
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: ['assessments', id] });
      queryClient.invalidateQueries({ queryKey: ['assessments'] });
    },
    meta: {
      SUCCESS_MESSAGE: 'Assessment deleted',
      ERROR_MESSAGE: 'Failed to delete assessment',
    },
  });

  return {
    deleteAssessment: mutation.mutateAsync,
    isLoading: mutation.isPending,
    ...mutation,
  };
};

export const usePublishAssessment = () => {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async (id: string) => {
      const response = await apiClient.assessments[':id'].publish.$post({
        param: { id },
      });
      if (!response.ok) {
        await throwApiError(response);
      }
      return response.json();
    },
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: ['assessments', id] });
      queryClient.invalidateQueries({ queryKey: ['assessments'] });
    },
    meta: {
      SUCCESS_MESSAGE: 'Assessment published',
      ERROR_MESSAGE: 'Failed to publish assessment',
    },
  });

  return {
    publishAssessment: mutation.mutateAsync,
    isLoading: mutation.isPending,
    ...mutation,
  };
};

export const useArchiveAssessment = () => {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async (id: string) => {
      const response = await apiClient.assessments[':id'].archive.$post({
        param: { id },
      });
      if (!response.ok) {
        await throwApiError(response);
      }
      return response.json();
    },
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: ['assessments', id] });
      queryClient.invalidateQueries({ queryKey: ['assessments'] });
    },
    meta: {
      SUCCESS_MESSAGE: 'Assessment closed',
      ERROR_MESSAGE: 'Failed to close assessment',
    },
  });

  return {
    archiveAssessment: mutation.mutateAsync,
    isLoading: mutation.isPending,
    ...mutation,
  };
};

// ============================================================
// Questions
// ============================================================

export const useCreateQuestion = (assessmentId: string) => {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async (data: CreateQuestionSchema) => {
      const response = await apiClient.assessments[':id'].questions.$post({
        param: { id: assessmentId },
        json: data,
      });
      if (!response.ok) {
        await throwApiError(response);
      }
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['assessments', assessmentId] });
    },
    meta: {
      SUCCESS_MESSAGE: 'Question added',
      ERROR_MESSAGE: 'Failed to add question',
    },
  });

  return {
    createQuestion: mutation.mutateAsync,
    isLoading: mutation.isPending,
    ...mutation,
  };
};

export const useUpdateQuestion = (assessmentId: string) => {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async ({
      questionId,
      data,
    }: {
      questionId: string;
      data: UpdateQuestionSchema;
    }) => {
      const response = await apiClient.assessments[':id'].questions[':questionId'].$patch({
        param: { id: assessmentId, questionId },
        json: data,
      });
      if (!response.ok) {
        await throwApiError(response);
      }
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['assessments', assessmentId] });
    },
    meta: {
      SUCCESS_MESSAGE: 'Question updated',
      ERROR_MESSAGE: 'Failed to update question',
    },
  });

  return {
    updateQuestion: mutation.mutateAsync,
    isLoading: mutation.isPending,
    ...mutation,
  };
};

export const useDeleteQuestion = (assessmentId: string) => {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async (questionId: string) => {
      const response = await apiClient.assessments[':id'].questions[':questionId'].$delete({
        param: { id: assessmentId, questionId },
      });
      if (!response.ok) {
        await throwApiError(response);
      }
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['assessments', assessmentId] });
    },
    meta: {
      SUCCESS_MESSAGE: 'Question removed',
      ERROR_MESSAGE: 'Failed to remove question',
    },
  });

  return {
    deleteQuestion: mutation.mutateAsync,
    isLoading: mutation.isPending,
    ...mutation,
  };
};

export const useReorderQuestions = (assessmentId: string) => {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async (order: { id: string; position: number }[]) => {
      const response = await apiClient.assessments[':id'].questions.reorder.$post({
        param: { id: assessmentId },
        json: { order },
      });
      if (!response.ok) {
        await throwApiError(response);
      }
      return response.json();
    },
    // Reorder is client-authoritative (only `position` changes, nothing is
    // server-derived), so apply it optimistically and skip the refetch. On
    // error we roll back to the pre-drag snapshot.
    onMutate: async (order) => {
      const predicate = (query: { queryKey: unknown }) =>
        Array.isArray(query.queryKey) &&
        query.queryKey[0] === 'assessments' &&
        query.queryKey[1] === assessmentId;
      await queryClient.cancelQueries({ predicate });
      const snapshots = queryClient.getQueriesData({ predicate });

      const positionById = new Map(order.map((o) => [o.id, o.position]));
      patchAssessmentQuestions(queryClient, assessmentId, (questions) =>
        questions
          .map((q) => (positionById.has(q.id) ? { ...q, position: positionById.get(q.id) } : q))
          .sort((a, b) => a.position - b.position)
      );

      return { snapshots };
    },
    onError: (_err, _order, context) => {
      context?.snapshots?.forEach(([key, data]) => queryClient.setQueryData(key, data));
    },
    meta: {
      ERROR_MESSAGE: 'Failed to reorder questions',
    },
  });

  return {
    reorderQuestions: mutation.mutateAsync,
    isLoading: mutation.isPending,
    ...mutation,
  };
};

export const useLinkQuestion = (assessmentId: string) => {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async (data: { libraryQuestionId: string; position: number; points?: number }) => {
      const response = await (apiClient.assessments[':id'].questions as any).link.$post({
        param: { id: assessmentId },
        json: data,
      });
      if (!response.ok) {
        await throwApiError(response);
      }
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['assessments', assessmentId] });
    },
    meta: {
      SUCCESS_MESSAGE: 'Question added from library',
      ERROR_MESSAGE: 'Failed to add question',
    },
  });

  return {
    linkQuestion: mutation.mutateAsync,
    isLoading: mutation.isPending,
    ...mutation,
  };
};

export const useAddTemplateQuestion = (assessmentId: string) => {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async (data: { templateId: string; position: number }) => {
      const response = await apiClient.assessments[':id'].questions['from-template'].$post({
        param: { id: assessmentId },
        json: data,
      });
      if (!response.ok) {
        await throwApiError(response);
      }
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['assessments', assessmentId] });
      queryClient.invalidateQueries({ queryKey: ['questions'], exact: true });
    },
    meta: {
      SUCCESS_MESSAGE: 'Question added',
      ERROR_MESSAGE: "Couldn't add the question",
    },
  });

  return {
    addTemplateQuestion: mutation.mutateAsync,
    ...mutation,
  };
};

// ============================================================
// Test Cases
// ============================================================

export const useCreateTestCase = (assessmentId: string, questionId: string) => {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async (data: CreateTestCaseSchema) => {
      const response = await apiClient.assessments[':id'].questions[':questionId'][
        'test-cases'
      ].$post({
        param: { id: assessmentId, questionId },
        json: data,
      });
      if (!response.ok) {
        await throwApiError(response);
      }
      return (await response.json()) as unknown as CachedTestCase;
    },
    onSuccess: (newTestCase) => {
      patchAssessmentQuestions(queryClient, assessmentId, (questions) =>
        questions.map((q) =>
          q.id === questionId
            ? {
                ...q,
                testCases: [...(q.testCases ?? []), newTestCase].sort(
                  (a: CachedTestCase, b: CachedTestCase) => a.position - b.position
                ),
              }
            : q
        )
      );
    },
    meta: {
      SUCCESS_MESSAGE: 'Test case added',
      ERROR_MESSAGE: 'Failed to add test case',
    },
  });

  return {
    createTestCase: mutation.mutateAsync,
    isLoading: mutation.isPending,
    ...mutation,
  };
};

export const useUpdateTestCase = (assessmentId: string, questionId: string) => {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async ({
      testCaseId,
      data,
    }: {
      testCaseId: string;
      data: UpdateTestCaseSchema;
    }) => {
      const response = await apiClient.assessments[':id'].questions[':questionId']['test-cases'][
        ':testCaseId'
      ].$patch({
        param: { id: assessmentId, questionId, testCaseId },
        json: data,
      });
      if (!response.ok) {
        await throwApiError(response);
      }
      return (await response.json()) as unknown as CachedTestCase;
    },
    onSuccess: (updatedTestCase) => {
      patchAssessmentQuestions(queryClient, assessmentId, (questions) =>
        questions.map((q) =>
          q.id === questionId
            ? {
                ...q,
                testCases: (q.testCases ?? [])
                  .map((tc: CachedTestCase) =>
                    tc.id === updatedTestCase.id ? updatedTestCase : tc
                  )
                  .sort((a: CachedTestCase, b: CachedTestCase) => a.position - b.position),
              }
            : q
        )
      );
    },
    meta: {
      SUCCESS_MESSAGE: 'Test case updated',
      ERROR_MESSAGE: 'Failed to update test case',
    },
  });

  return {
    updateTestCase: mutation.mutateAsync,
    isLoading: mutation.isPending,
    ...mutation,
  };
};

export const useDeleteTestCase = (assessmentId: string, questionId: string) => {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async (testCaseId: string) => {
      const response = await apiClient.assessments[':id'].questions[':questionId']['test-cases'][
        ':testCaseId'
      ].$delete({
        param: { id: assessmentId, questionId, testCaseId },
      });
      if (!response.ok) {
        await throwApiError(response);
      }
      return response.json();
    },
    onSuccess: (_data, testCaseId) => {
      patchAssessmentQuestions(queryClient, assessmentId, (questions) =>
        questions.map((q) =>
          q.id === questionId
            ? {
                ...q,
                testCases: (q.testCases ?? []).filter((tc: { id: string }) => tc.id !== testCaseId),
              }
            : q
        )
      );
    },
    meta: {
      SUCCESS_MESSAGE: 'Test case deleted',
      ERROR_MESSAGE: 'Failed to delete test case',
    },
  });

  return {
    deleteTestCase: mutation.mutateAsync,
    isLoading: mutation.isPending,
    ...mutation,
  };
};

// ============================================================
// Submissions
// ============================================================

// While an ended attempt's final code is being graded, poll until it's done.
const isGrading = (data: unknown) => {
  const rows = (Array.isArray(data) ? data : [data]) as {
    status?: string;
    gradedAt?: string | null;
  }[];
  return rows.some(
    (r) => r && (r.status === 'submitted' || r.status === 'expired') && r.gradedAt === null
  );
};

export const useSubmissions = (assessmentId: string) => {
  const query = useQuery({
    queryKey: ['assessments', assessmentId, 'submissions'],
    queryFn: async () => {
      const response = await apiClient.assessments[':id'].submissions.$get({
        param: { id: assessmentId },
      });
      if (!response.ok) {
        throw new Error('Failed to fetch submissions');
      }
      return response.json();
    },
    enabled: !!assessmentId,
    refetchInterval: (query) => (isGrading(query.state.data) ? 5000 : false),
    meta: {
      ERROR_MESSAGE: 'Failed to fetch submissions',
    },
  });

  return {
    submissions: query.data,
    ...query,
  };
};

export const useSubmission = (assessmentId: string, subId: string) => {
  const query = useQuery({
    queryKey: ['assessments', assessmentId, 'submissions', subId],
    queryFn: async () => {
      const response = await apiClient.assessments[':id'].submissions[':subId'].$get({
        param: { id: assessmentId, subId },
      });
      if (!response.ok) {
        throw new Error('Failed to fetch submission');
      }
      return response.json();
    },
    enabled: !!assessmentId && !!subId,
    refetchInterval: (query) => (isGrading(query.state.data) ? 5000 : false),
    meta: {
      ERROR_MESSAGE: 'Failed to fetch submission details',
    },
  });

  return {
    submission: query.data,
    ...query,
  };
};

export const useBulkInvite = (assessmentId: string) => {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async (data: BulkInviteSchema) => {
      const response = await apiClient.assessments[':id'].submissions.bulk.$post({
        param: { id: assessmentId },
        json: data,
      });
      if (!response.ok) {
        await throwApiError(response);
      }
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['assessments', assessmentId, 'submissions'] });
      queryClient.invalidateQueries({ queryKey: ['assessments'] });
      queryClient.invalidateQueries({ queryKey: ['candidates'] });
      queryClient.invalidateQueries({ queryKey: ['billing', 'usage'] });
    },
    meta: {
      ERROR_MESSAGE: 'Failed to send invites',
    },
  });

  return {
    bulkInvite: mutation.mutateAsync,
    isLoading: mutation.isPending,
    ...mutation,
  };
};

export const useResendInvite = (assessmentId: string) => {
  const mutation = useMutation({
    mutationFn: async (subId: string) => {
      const response = await apiClient.assessments[':id'].submissions[':subId'].resend.$post({
        param: { id: assessmentId, subId },
      });
      if (!response.ok) {
        await throwApiError(response);
      }
      return response.json();
    },
    meta: {
      ERROR_MESSAGE: 'Failed to resend invite',
    },
  });

  return {
    resendInvite: mutation.mutateAsync,
    isLoading: mutation.isPending,
    ...mutation,
  };
};

export const useExtendSubmission = (assessmentId: string) => {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async ({ subId, minutes }: { subId: string; minutes: number }) => {
      const response = await apiClient.assessments[':id'].submissions[':subId'].extend.$post({
        param: { id: assessmentId, subId },
        json: { minutes },
      });
      if (!response.ok) {
        await throwApiError(response);
      }
      return response.json();
    },
    onSuccess: (_, { subId }) => {
      queryClient.invalidateQueries({ queryKey: ['assessments', assessmentId, 'submissions'] });
      queryClient.invalidateQueries({
        queryKey: ['assessments', assessmentId, 'submissions', subId],
      });
    },
    meta: {
      SUCCESS_MESSAGE: 'Time added',
      ERROR_MESSAGE: 'Failed to add time',
    },
  });

  return {
    extendSubmission: mutation.mutateAsync,
    isLoading: mutation.isPending,
    ...mutation,
  };
};

export const useGradeSubmission = (assessmentId: string) => {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async ({ subId, data }: { subId: string; data: GradeSubmissionSchema }) => {
      const response = await apiClient.assessments[':id'].submissions[':subId'].grade.$post({
        param: { id: assessmentId, subId },
        json: data,
      });
      if (!response.ok) {
        await throwApiError(response);
      }
      return response.json();
    },
    onSuccess: (_, { subId }) => {
      queryClient.invalidateQueries({
        queryKey: ['assessments', assessmentId, 'submissions', subId],
      });
      queryClient.invalidateQueries({
        queryKey: ['assessments', assessmentId, 'submissions'],
      });
    },
    meta: {
      SUCCESS_MESSAGE: 'Review saved',
      ERROR_MESSAGE: 'Failed to save review',
    },
  });

  return {
    gradeSubmission: mutation.mutateAsync,
    isLoading: mutation.isPending,
    ...mutation,
  };
};

export const useArchiveSubmission = (assessmentId: string) => {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async ({ subId, archived }: { subId: string; archived: boolean }) => {
      const endpoint = archived
        ? apiClient.assessments[':id'].submissions[':subId'].archive
        : apiClient.assessments[':id'].submissions[':subId'].unarchive;
      const response = await endpoint.$post({
        param: { id: assessmentId, subId },
      });
      if (!response.ok) {
        await throwApiError(response);
      }
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ['assessments', assessmentId, 'submissions'],
      });
    },
    meta: {
      SUCCESS_MESSAGE: 'Submission updated',
      ERROR_MESSAGE: 'Failed to update submission',
    },
  });

  return {
    archiveSubmission: mutation.mutateAsync,
    isLoading: mutation.isPending,
    ...mutation,
  };
};

// ============================================================
// Candidates
// ============================================================

export const useCandidate = (candidateId: string) => {
  const query = useQuery({
    queryKey: ['candidates', candidateId],
    queryFn: async () => {
      const response = await apiClient.candidates[':id'].$get({ param: { id: candidateId } });
      if (!response.ok) {
        throw new Error('Failed to fetch candidate');
      }
      return response.json();
    },
    enabled: !!candidateId,
    meta: {
      ERROR_MESSAGE: 'Failed to fetch candidate',
    },
  });

  return {
    candidate: query.data,
    ...query,
  };
};

export const useCandidates = () => {
  const query = useQuery({
    queryKey: ['candidates'],
    queryFn: async () => {
      const response = await apiClient.candidates.$get();
      if (!response.ok) {
        throw new Error('Failed to fetch candidates');
      }
      return response.json();
    },
    meta: {
      ERROR_MESSAGE: 'Failed to fetch candidates',
    },
  });

  return {
    candidates: query.data,
    ...query,
  };
};

export const useCreateCandidate = () => {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async (data: CreateCandidateSchema) => {
      const response = await apiClient.candidates.$post({
        json: data,
      });
      if (!response.ok) {
        await throwApiError(response);
      }
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['candidates'] });
    },
    meta: {
      SUCCESS_MESSAGE: 'Candidate created',
      ERROR_MESSAGE: 'Failed to create candidate',
    },
  });

  return {
    createCandidate: mutation.mutateAsync,
    isLoading: mutation.isPending,
    ...mutation,
  };
};
