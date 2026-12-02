import type { Id } from '@coderscreen/common/id';
import type { Parameter, TypeString } from '@coderscreen/common/types';
import { sql } from 'drizzle-orm';
import { boolean, index, integer, jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import type { AssessmentLanguage } from './assessment.db';
import { organization, user } from './user.db';

/** `written` questions get a text answer and are always graded by hand. */
export type QuestionKind = 'code' | 'written';

export const questionLibraryTable = pgTable(
  'question_library',
  {
    id: text('id').primaryKey().$type<Id<'questionLibrary'>>(),
    createdAt: timestamp('created_at', { mode: 'string', withTimezone: true })
      .default(sql`now()`)
      .notNull(),
    updatedAt: timestamp('updated_at', { mode: 'string', withTimezone: true })
      .default(sql`now()`)
      .notNull(),
    organizationId: text('organization_id').references(() => organization.id, {
      onDelete: 'cascade',
    }),
    createdByUserId: text('created_by_user_id').references(() => user.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    kind: text('kind').$type<QuestionKind>().notNull().default('code'),
    description: jsonb('description').$type<Record<string, unknown>>().notNull(),
    // What a good answer looks like. Only the hiring team ever sees it.
    referenceAnswer: text('reference_answer'),
    functionName: text('function_name').notNull().default(''),
    parameters: jsonb('parameters').$type<Parameter[]>().notNull().default([]),
    returnType: text('return_type').$type<TypeString>().notNull().default('null'),
    starterCode: jsonb('starter_code')
      .$type<Partial<Record<AssessmentLanguage, string>>>()
      .notNull()
      .default({}),
    // Candidates start from an empty editor instead of the generated stub.
    // Tests still call the function, so they write its signature themselves.
    blankStarter: boolean('blank_starter').notNull().default(false),
    timeLimitSeconds: integer('time_limit_seconds'),
    isPublic: boolean('is_public').notNull().default(false),
  },
  (t) => [index('idx_question_library_org').on(t.organizationId)]
);

export type QuestionLibraryEntity = typeof questionLibraryTable.$inferSelect;
