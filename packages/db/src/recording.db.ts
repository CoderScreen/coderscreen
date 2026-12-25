import type { Id } from '@coderscreen/common/id';
import { sql } from 'drizzle-orm';
import { check, index, integer, jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import { assessmentSubmissionTable } from './assessmentSubmission.db';
import { roomTable } from './room.db';
import { organization } from './user.db';

export type RecordingStatus = 'recording' | 'finalizing' | 'ready' | 'incomplete' | 'failed';

/** Matches StreamMeta in @coderscreen/recording. */
export interface RecordingStreamMeta {
  name: string;
  kind: string;
  trust: 'server' | 'client' | 'self_reported';
  segments: { seq: number; startMs: number; endMs: number; bytes: number; records: number }[];
  finalHash?: string;
}

/**
 * One recorded session, owned by exactly one room or assessment attempt.
 * Segments live in R2; this row is the index for lists, access and retention.
 */
export const recordingTable = pgTable(
  'recordings',
  {
    id: text('id').primaryKey().$type<Id<'recording'>>(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    roomId: text('room_id')
      .unique()
      .references(() => roomTable.id, { onDelete: 'cascade' })
      .$type<Id<'room'>>(),
    assessmentSubmissionId: text('assessment_submission_id')
      .unique()
      .references(() => assessmentSubmissionTable.id, { onDelete: 'cascade' })
      .$type<Id<'assessmentSubmission'>>(),
    status: text('status').$type<RecordingStatus>().notNull().default('recording'),
    formatVersion: integer('format_version').notNull().default(1),
    streams: jsonb('streams').$type<RecordingStreamMeta[]>().notNull().default([]),
    // Keyed by analyzer id: { [id]: { version, data } }.
    summary: jsonb('summary').$type<Record<string, { version: number; data: unknown }>>(),
    // Why a recording is incomplete or failed, for support.
    problems: jsonb('problems').$type<unknown[]>(),
    startedAt: timestamp('started_at', { mode: 'string', withTimezone: true }),
    endedAt: timestamp('ended_at', { mode: 'string', withTimezone: true }),
    activeMs: integer('active_ms'),
    finalizedAt: timestamp('finalized_at', { mode: 'string', withTimezone: true }),
    // Each finalize run gets its own Workflow instance id.
    finalizeCount: integer('finalize_count').notNull().default(0),
    expiresAt: timestamp('expires_at', { mode: 'string', withTimezone: true }),
    createdAt: timestamp('created_at', { mode: 'string', withTimezone: true })
      .default(sql`now()`)
      .notNull(),
    updatedAt: timestamp('updated_at', { mode: 'string', withTimezone: true })
      .default(sql`now()`)
      .notNull(),
  },
  (t) => [
    index('idx_recordings_org').on(t.organizationId),
    index('idx_recordings_expires_at').on(t.expiresAt),
    check('recordings_one_owner', sql`num_nonnulls(${t.roomId}, ${t.assessmentSubmissionId}) = 1`),
  ]
);

export type RecordingEntity = typeof recordingTable.$inferSelect;
