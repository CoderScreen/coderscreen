CREATE TABLE "recording_batches" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"recording_id" text NOT NULL,
	"writer_id" text NOT NULL,
	"seq" integer NOT NULL,
	"records" json NOT NULL,
	"first_ms" bigint NOT NULL,
	"chars" integer NOT NULL,
	"sent_ms" bigint NOT NULL,
	"received_ms" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "recording_batches" ADD CONSTRAINT "recording_batches_recording_id_recordings_id_fk" FOREIGN KEY ("recording_id") REFERENCES "public"."recordings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uniq_recording_batches" ON "recording_batches" USING btree ("recording_id","writer_id","seq");