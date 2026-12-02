import { idString } from '@coderscreen/common/id';
import { z } from 'zod';

// A question's full list of test cases, saved together with the question.
// Cases with an id update that case; cases without one are new; existing cases
// missing from the list are deleted. Order in the list is the position.
export const QuestionTestCaseInputSchema = z.object({
  id: idString('questionLibraryTestCase').optional(),
  label: z.string().max(200).optional().default(''),
  args: z.array(z.unknown()),
  expectedReturn: z.unknown(),
  isHidden: z.boolean().optional().default(false),
});

export const QuestionTestCasesSchema = z.array(QuestionTestCaseInputSchema).max(100);

export type QuestionTestCaseInput = z.infer<typeof QuestionTestCaseInputSchema>;
