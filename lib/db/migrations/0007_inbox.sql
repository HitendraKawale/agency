-- Numbered 0005 and 0006 on their branch until main added its own. A preview or a laptop may have run them then, so running them again changes nothing.
CREATE TABLE IF NOT EXISTS "message" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "message_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"project_id" text NOT NULL,
	"crew_id" text NOT NULL,
	"body" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "note" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "note_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"project_id" text NOT NULL,
	"crew_id" text NOT NULL,
	"body" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "request" ADD COLUMN IF NOT EXISTS "spam_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "message" DROP CONSTRAINT IF EXISTS "message_project_id_project_id_fk";--> statement-breakpoint
ALTER TABLE "message" ADD CONSTRAINT "message_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message" DROP CONSTRAINT IF EXISTS "message_crew_id_crew_id_fk";--> statement-breakpoint
ALTER TABLE "message" ADD CONSTRAINT "message_crew_id_crew_id_fk" FOREIGN KEY ("crew_id") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "note" DROP CONSTRAINT IF EXISTS "note_project_id_project_id_fk";--> statement-breakpoint
ALTER TABLE "note" ADD CONSTRAINT "note_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "note" DROP CONSTRAINT IF EXISTS "note_crew_id_crew_id_fk";--> statement-breakpoint
ALTER TABLE "note" ADD CONSTRAINT "note_crew_id_crew_id_fk" FOREIGN KEY ("crew_id") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "message_project_at" ON "message" USING btree ("project_id","at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "note_project_at" ON "note" USING btree ("project_id","at");