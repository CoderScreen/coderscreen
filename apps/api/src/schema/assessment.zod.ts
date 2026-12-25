import { idString } from '@coderscreen/common/id';
import { z } from 'zod';
import { QuestionTestCasesSchema } from './questionTestCases.zod';

export const AssessmentLanguageSchema = z.enum([
  'typescript',
  'javascript',
  'python',
  'bash',
  'rust',
  'c++',
  'c',
  'java',
  'go',
  'php',
  'ruby',
]);

export const AssessmentModeSchema = z.enum(['sequential', 'independent']);
export const AssessmentStatusSchema = z.enum(['draft', 'active', 'archived']);

// === Assessment ===

export const AssessmentSchema = z.object({
  id: idString('assessment'),
  createdAt: z.string(),
  updatedAt: z.string(),
  title: z.string().min(1).max(200),
  description: z.string(),
  mode: AssessmentModeSchema,
  status: AssessmentStatusSchema,
  allowedLanguages: z.array(AssessmentLanguageSchema).min(1),
  timeLimitSeconds: z.number().int().positive().nullable(),
});

export const CreateAssessmentSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().optional().default(''),
  mode: AssessmentModeSchema,
  allowedLanguages: z.array(AssessmentLanguageSchema).min(1),
  timeLimitSeconds: z.number().int().positive().nullable().optional().default(null),
});

export const UpdateAssessmentSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  description: z.string().optional(),
  mode: AssessmentModeSchema.optional(),
  allowedLanguages: z.array(AssessmentLanguageSchema).min(1).optional(),
  timeLimitSeconds: z.number().int().positive().nullable().optional(),
});

// === Question ===

const IDENT_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

// Empty means no function: the candidate starts from a blank editor and the
// question is graded by hand. Test cases need a function name.
const FunctionNameSchema = z.union([z.literal(''), z.string().regex(IDENT_RE)]);
const QuestionKindSchema = z.enum(['code', 'written']);
const ReferenceAnswerSchema = z.string().max(20000).nullable();

export const TypeStringSchema = z.string().regex(/^(string|int|float|bool|null|object|array<.+>)$/);

export const ParameterSchema = z.object({
  name: z.string().min(1).regex(IDENT_RE),
  type: TypeStringSchema,
});

export const SignatureSchema = z.object({
  functionName: z.string().min(1).regex(IDENT_RE),
  parameters: z.array(ParameterSchema).max(10),
  returnType: TypeStringSchema,
});

export const StarterCodeMapSchema = z.record(AssessmentLanguageSchema, z.string());

export const AssessmentQuestionSchema = z.object({
  id: idString('assessmentQuestion'),
  createdAt: z.string(),
  updatedAt: z.string(),
  assessmentId: idString('assessment'),
  questionId: idString('questionLibrary'),
  position: z.number().int().min(0),
  points: z.number().int().min(0).max(10000),
  // Flattened from library question
  title: z.string().min(1).max(200),
  description: z.record(z.any()),
  kind: QuestionKindSchema,
  referenceAnswer: z.string().nullable(),
  functionName: z.string(),
  parameters: z.array(ParameterSchema),
  returnType: TypeStringSchema,
  starterCode: StarterCodeMapSchema,
  blankStarter: z.boolean(),
  timeLimitSeconds: z.number().int().positive().nullable(),
});

export const CreateQuestionSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.record(z.any()),
  position: z.number().int().min(0),
  points: z.number().int().min(0).max(10000).optional().default(100),
  timeLimitSeconds: z.number().int().positive().nullable().optional().default(null),
  kind: QuestionKindSchema.optional().default('code'),
  referenceAnswer: ReferenceAnswerSchema.optional().default(null),
  functionName: FunctionNameSchema.optional().default(''),
  parameters: z.array(ParameterSchema).max(10).optional().default([]),
  returnType: TypeStringSchema.optional().default('null'),
  starterCode: StarterCodeMapSchema.optional().default({}),
  blankStarter: z.boolean().optional().default(false),
  testCases: QuestionTestCasesSchema.optional(),
});

export const UpdateQuestionSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  description: z.record(z.any()).optional(),
  position: z.number().int().min(0).optional(),
  points: z.number().int().min(0).max(10000).optional(),
  timeLimitSeconds: z.number().int().positive().nullable().optional(),
  kind: QuestionKindSchema.optional(),
  referenceAnswer: ReferenceAnswerSchema.optional(),
  functionName: FunctionNameSchema.optional(),
  parameters: z.array(ParameterSchema).max(10).optional(),
  returnType: TypeStringSchema.optional(),
  starterCode: StarterCodeMapSchema.optional(),
  blankStarter: z.boolean().optional(),
  testCases: QuestionTestCasesSchema.optional(),
});

export const ReorderQuestionsSchema = z.object({
  order: z.array(
    z.object({
      id: idString('assessmentQuestion'),
      position: z.number().int().min(0),
    })
  ),
});

// === Test Case ===

export const TestCaseSchema = z.object({
  id: idString('questionLibraryTestCase'),
  createdAt: z.string(),
  updatedAt: z.string(),
  questionId: idString('questionLibrary'),
  label: z.string(),
  args: z.array(z.unknown()),
  expectedReturn: z.unknown(),
  isHidden: z.boolean(),
  position: z.number().int().min(0),
});

export const CreateTestCaseSchema = z.object({
  label: z.string().optional().default(''),
  args: z.array(z.unknown()),
  expectedReturn: z.unknown(),
  isHidden: z.boolean().optional().default(false),
  position: z.number().int().min(0).optional().default(0),
});

export const UpdateTestCaseSchema = z.object({
  label: z.string().optional(),
  args: z.array(z.unknown()).optional(),
  expectedReturn: z.unknown().optional(),
  isHidden: z.boolean().optional(),
  position: z.number().int().min(0).optional(),
});

// === Candidate ===

export const CandidateSchema = z.object({
  id: idString('candidate'),
  createdAt: z.string(),
  updatedAt: z.string(),
  name: z.string().min(1),
  email: z.string().email(),
});

export const CreateCandidateSchema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
});

// === Submission ===

export const SubmissionStatusSchema = z.enum([
  'not_started',
  'in_progress',
  'submitted',
  'expired',
  'graded',
]);

export const SubmissionDecisionSchema = z.enum(['advance', 'reject']);

export const SubmissionSchema = z.object({
  id: idString('assessmentSubmission'),
  createdAt: z.string(),
  updatedAt: z.string(),
  assessmentId: idString('assessment'),
  candidateId: idString('candidate'),
  status: SubmissionStatusSchema,
  selectedLanguage: AssessmentLanguageSchema.nullable(),
  startedAt: z.string().nullable(),
  submittedAt: z.string().nullable(),
  expiresAt: z.string().nullable(),
  totalScore: z.number().int().nullable(),
  maxScore: z.number().int().nullable(),
  gradingNotes: z.string(),
  decision: SubmissionDecisionSchema.nullable(),
  reviewedAt: z.string().nullable(),
  accessToken: z.string(),
  isArchived: z.boolean(),
  startBy: z.string().nullable(),
  inviteMessage: z.string().nullable(),
});

export const CreateSubmissionSchema = z.union([
  z.object({
    candidateId: idString('candidate'),
  }),
  z.object({
    candidateName: z.string().min(1),
    candidateEmail: z.string().email(),
  }),
]);

export const BulkInviteSchema = z.object({
  candidates: z
    .array(
      z.union([
        z.object({ candidateId: idString('candidate') }),
        z.object({ name: z.string().trim().min(1).optional(), email: z.string().trim().email() }),
      ])
    )
    .min(1)
    .max(100),
  // Days the candidate has to start. Null or missing means no deadline.
  startByDays: z.number().int().min(1).max(90).nullable().optional(),
  message: z.string().trim().max(2000).optional(),
});

export const ExtendSubmissionSchema = z.object({
  minutes: z
    .number()
    .int()
    .min(1)
    .max(60 * 24 * 30),
});

export const GradeSubmissionSchema = z.object({
  gradingNotes: z.string().optional(),
  // null clears a previous decision.
  decision: SubmissionDecisionSchema.nullable().optional(),
  questionScores: z
    .array(
      z.object({
        questionSubmissionId: idString('questionSubmission'),
        score: z.number().int().min(0),
      })
    )
    .optional(),
});

// === Candidate-Facing Schemas ===

export const StartAssessmentSchema = z.object({
  // Optional only when every question is a written answer.
  selectedLanguage: AssessmentLanguageSchema.optional(),
  // Sent by a start page that says so. Without it the attempt isn't recorded.
  agreedToRecording: z.boolean().optional(),
});

/** What one browser tab recorded since its last batch (src/recording/assessment.ts). */
export const RecordBatchSchema = z.object({
  writerId: z.string().uuid(),
  seq: z.number().int().min(0).max(1_000_000),
  /** The browser's clock when sending, to correct the times below. */
  sentAt: z.number().int(),
  records: z
    .array(
      z.object({ t: z.number().int(), stream: z.enum(['editor', 'events']), data: z.unknown() })
    )
    .min(1)
    .max(2000),
});

export const SaveCodeSchema = z.object({
  questionId: idString('assessmentQuestion'),
  code: z.string(),
});

export const RunTestsSchema = z.object({
  questionId: idString('assessmentQuestion'),
  code: z.string(),
});

export const ChangeLanguageSchema = z.object({
  selectedLanguage: AssessmentLanguageSchema,
});

export type ChangeLanguageSchema = z.infer<typeof ChangeLanguageSchema>;

// === Link Existing Library Question ===

export const LinkQuestionSchema = z.object({
  libraryQuestionId: idString('questionLibrary'),
  position: z.number().int().min(0),
  points: z.number().int().min(0).max(10000).optional().default(100),
});

export type LinkQuestionSchema = z.infer<typeof LinkQuestionSchema>;

export const AddTemplateQuestionSchema = z.object({
  templateId: idString('questionLibrary'),
  position: z.number().int().min(0),
  points: z.number().int().min(0).max(10000).optional().default(100),
});

// === Types ===

export type StartAssessmentSchema = z.infer<typeof StartAssessmentSchema>;
export type RecordBatchSchema = z.infer<typeof RecordBatchSchema>;
export type SaveCodeSchema = z.infer<typeof SaveCodeSchema>;
export type RunTestsSchema = z.infer<typeof RunTestsSchema>;
export type TypeStringSchema = z.infer<typeof TypeStringSchema>;
export type ParameterSchema = z.infer<typeof ParameterSchema>;
export type SignatureSchema = z.infer<typeof SignatureSchema>;
export type StarterCodeMapSchema = z.infer<typeof StarterCodeMapSchema>;
export type AssessmentSchema = z.infer<typeof AssessmentSchema>;
export type CreateAssessmentSchema = z.infer<typeof CreateAssessmentSchema>;
export type UpdateAssessmentSchema = z.infer<typeof UpdateAssessmentSchema>;
export type AssessmentQuestionSchema = z.infer<typeof AssessmentQuestionSchema>;
export type CreateQuestionSchema = z.infer<typeof CreateQuestionSchema>;
export type UpdateQuestionSchema = z.infer<typeof UpdateQuestionSchema>;
export type TestCaseSchema = z.infer<typeof TestCaseSchema>;
export type CreateTestCaseSchema = z.infer<typeof CreateTestCaseSchema>;
export type UpdateTestCaseSchema = z.infer<typeof UpdateTestCaseSchema>;
export type CandidateSchema = z.infer<typeof CandidateSchema>;
export type CreateCandidateSchema = z.infer<typeof CreateCandidateSchema>;
export type SubmissionSchema = z.infer<typeof SubmissionSchema>;
export type CreateSubmissionSchema = z.infer<typeof CreateSubmissionSchema>;
export type GradeSubmissionSchema = z.infer<typeof GradeSubmissionSchema>;
export type BulkInviteSchema = z.infer<typeof BulkInviteSchema>;
export type ExtendSubmissionSchema = z.infer<typeof ExtendSubmissionSchema>;
