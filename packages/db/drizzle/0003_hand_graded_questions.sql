ALTER TABLE "question_library" ADD COLUMN "kind" text DEFAULT 'code' NOT NULL;--> statement-breakpoint
ALTER TABLE "question_library" ADD COLUMN "reference_answer" text;--> statement-breakpoint
ALTER TABLE "question_submissions" ADD COLUMN "hand_graded" boolean DEFAULT false NOT NULL;