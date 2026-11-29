ALTER TABLE "assessment_submissions" ADD COLUMN "graded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "assessment_submissions" ADD COLUMN "grading_error" text;--> statement-breakpoint
ALTER TABLE "question_submissions" ADD COLUMN "is_final" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Attempts that ended before final grading existed are already final.
UPDATE "assessment_submissions" SET "graded_at" = coalesce("submitted_at", "expires_at", "updated_at") WHERE "status" IN ('submitted', 'expired', 'graded');
