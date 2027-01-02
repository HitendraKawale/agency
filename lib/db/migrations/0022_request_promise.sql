ALTER TABLE "request" ADD COLUMN "answer_by" date;--> statement-breakpoint
ALTER TABLE "request" ADD COLUMN "opened_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "request" ADD COLUMN "opened_by" text;--> statement-breakpoint
ALTER TABLE "request" ADD CONSTRAINT "request_opened_by_crew_id_fk" FOREIGN KEY ("opened_by") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;