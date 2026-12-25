import type { Id } from '@coderscreen/common/id';
import { sql } from 'drizzle-orm';
import {
  bigint,
  bigserial,
  check,
  index,
  integer,
  json,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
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

/** One change or event, as it was reported. `t` is on the reporter's clock. */
export interface RecordingBatchRecord {
  t: number;
  stream: string;
  data: unknown;
}

/**
 * What's been recorded of an attempt so far, held until it ends and is built
 * into segments. Each browser tab is a writer, and so is each event the server
 * saw. The unique index makes retries harmless, and a gap in `seq` means a
 * batch never arrived.
 */
export const recordingBatchTable = pgTable(
  'recording_batches',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    recordingId: text('recording_id')
      .notNull()
      .references(() => recordingTable.id, { onDelete: 'cascade' })
      .$type<Id<'recording'>>(),
    writerId: text('writer_id').notNull(),
    seq: integer('seq').notNull(),
    // Not jsonb, which rejects some text people can type or paste (NUL
    // characters, half an emoji).
    records: json('records').$type<RecordingBatchRecord[]>().notNull(),
    // Kept separately so a build can plan its reads without loading `records`.
    firstMs: bigint('first_ms', { mode: 'number' }).notNull(),
    chars: integer('chars').notNull(),
    // The writer's clock and ours, for the same moment.
    sentMs: bigint('sent_ms', { mode: 'number' }).notNull(),
    receivedMs: bigint('received_ms', { mode: 'number' }).notNull(),
  },
  (t) => [uniqueIndex('uniq_recording_batches').on(t.recordingId, t.writerId, t.seq)]
);
