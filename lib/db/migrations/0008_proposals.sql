-- Numbered 0005 and 0006 on their branch until main added its own. A preview or a laptop may have run them then, so running them again changes nothing.
CREATE TABLE IF NOT EXISTS "acceptance" (
	"project_id" text PRIMARY KEY NOT NULL,
	"version_id" bigint NOT NULL,
	"plan" text NOT NULL,
	"price_paise" bigint NOT NULL,
	"signer_name" text NOT NULL,
	"company" text NOT NULL,
	"po_number" text,
	"signature" text NOT NULL,
	"email" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "proposal" (
	"project_id" text PRIMARY KEY NOT NULL,
	"number" text NOT NULL,
	"draft" jsonb,
	"draft_rev" integer DEFAULT 0 NOT NULL,
	"draft_by" text,
	"draft_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "proposal_number_unique" UNIQUE("number")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "proposal_version" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "proposal_version_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"project_id" text NOT NULL,
	"version" integer NOT NULL,
	"content" jsonb NOT NULL,
	"total_paise" bigint NOT NULL,
	"valid_until" date NOT NULL,
	"note" text NOT NULL,
	"sent_by" text NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "proposal_version_number" UNIQUE("project_id","version")
);
--> statement-breakpoint
ALTER TABLE "message" ALTER COLUMN "crew_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "message" ADD COLUMN IF NOT EXISTS "client_name" text;--> statement-breakpoint
ALTER TABLE "message" ADD COLUMN IF NOT EXISTS "kind" text;--> statement-breakpoint
ALTER TABLE "message" ADD COLUMN IF NOT EXISTS "anchor" text;--> statement-breakpoint
ALTER TABLE "acceptance" DROP CONSTRAINT IF EXISTS "acceptance_project_id_project_id_fk";--> statement-breakpoint
ALTER TABLE "acceptance" ADD CONSTRAINT "acceptance_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "acceptance" DROP CONSTRAINT IF EXISTS "acceptance_version_id_proposal_version_id_fk";--> statement-breakpoint
ALTER TABLE "acceptance" ADD CONSTRAINT "acceptance_version_id_proposal_version_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."proposal_version"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proposal" DROP CONSTRAINT IF EXISTS "proposal_project_id_project_id_fk";--> statement-breakpoint
ALTER TABLE "proposal" ADD CONSTRAINT "proposal_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proposal" DROP CONSTRAINT IF EXISTS "proposal_draft_by_crew_id_fk";--> statement-breakpoint
ALTER TABLE "proposal" ADD CONSTRAINT "proposal_draft_by_crew_id_fk" FOREIGN KEY ("draft_by") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proposal_version" DROP CONSTRAINT IF EXISTS "proposal_version_project_id_proposal_project_id_fk";--> statement-breakpoint
ALTER TABLE "proposal_version" ADD CONSTRAINT "proposal_version_project_id_proposal_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."proposal"("project_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proposal_version" DROP CONSTRAINT IF EXISTS "proposal_version_sent_by_crew_id_fk";--> statement-breakpoint
ALTER TABLE "proposal_version" ADD CONSTRAINT "proposal_version_sent_by_crew_id_fk" FOREIGN KEY ("sent_by") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message" DROP CONSTRAINT IF EXISTS "message_one_author";--> statement-breakpoint
ALTER TABLE "message" ADD CONSTRAINT "message_one_author" CHECK (("message"."crew_id" is null) <> ("message"."client_name" is null));