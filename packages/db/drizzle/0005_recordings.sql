CREATE TABLE "recordings" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"room_id" text,
	"assessment_submission_id" text,
	"status" text DEFAULT 'recording' NOT NULL,
	"format_version" integer DEFAULT 1 NOT NULL,
	"streams" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"summary" jsonb,
	"problems" jsonb,
	"started_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"active_ms" integer,
	"finalized_at" timestamp with time zone,
	"finalize_count" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recordings_room_id_unique" UNIQUE("room_id"),
	CONSTRAINT "recordings_assessment_submission_id_unique" UNIQUE("assessment_submission_id"),
	CONSTRAINT "recordings_one_owner" CHECK (num_nonnulls("recordings"."room_id", "recordings"."assessment_submission_id") = 1)
);
--> statement-breakpoint
ALTER TABLE "recordings" ADD CONSTRAINT "recordings_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recordings" ADD CONSTRAINT "recordings_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recordings" ADD CONSTRAINT "recordings_assessment_submission_id_assessment_submissions_id_fk" FOREIGN KEY ("assessment_submission_id") REFERENCES "public"."assessment_submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_recordings_org" ON "recordings" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "idx_recordings_expires_at" ON "recordings" USING btree ("expires_at");