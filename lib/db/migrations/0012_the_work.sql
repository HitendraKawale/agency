CREATE TABLE "application" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "application_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"idem" text,
	"role" text NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"links" text DEFAULT '' NOT NULL,
	"body" text NOT NULL,
	"step" text DEFAULT 'new' NOT NULL,
	"owner_id" text,
	"rev" integer DEFAULT 0 NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "application_idem_unique" UNIQUE("idem")
);
--> statement-breakpoint
CREATE TABLE "application_note" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "application_note_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"application_id" bigint NOT NULL,
	"crew_id" text NOT NULL,
	"body" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "automation" (
	"id" text PRIMARY KEY NOT NULL,
	"on" boolean DEFAULT false NOT NULL,
	"by" text,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "broadcast" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "broadcast_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"subject" text DEFAULT '' NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"audience" text DEFAULT 'clients' NOT NULL,
	"rev" integer DEFAULT 0 NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"send_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"sent_by" text
);
--> statement-breakpoint
CREATE TABLE "change" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "change_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"project_id" text NOT NULL,
	"message_id" bigint,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"basis" text NOT NULL,
	"price_paise" bigint NOT NULL,
	"days" integer DEFAULT 0 NOT NULL,
	"rev" integer DEFAULT 0 NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"priced_at" timestamp with time zone,
	"priced_by" text,
	"answer" text,
	"answered_at" timestamp with time zone,
	"answered_by" text,
	"done_at" timestamp with time zone,
	"withdrawn_at" timestamp with time zone,
	CONSTRAINT "change_answer_whole" CHECK (num_nonnulls("change"."answer", "change"."answered_at", "change"."answered_by") in (0, 3)),
	CONSTRAINT "change_price" CHECK ("change"."price_paise" >= 0)
);
--> statement-breakpoint
CREATE TABLE "check_run" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "check_run_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	"ok" boolean NOT NULL,
	"ms" integer NOT NULL,
	"detail" text,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cost_line" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "cost_line_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"project_id" text NOT NULL,
	"label" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"monthly_paise" bigint NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	CONSTRAINT "cost_line_some" CHECK ("cost_line"."monthly_paise" >= 0)
);
--> statement-breakpoint
CREATE TABLE "decision" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "decision_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"title" text NOT NULL,
	"project_id" text,
	"context" text DEFAULT '' NOT NULL,
	"decided" text DEFAULT '' NOT NULL,
	"consequences" text DEFAULT '' NOT NULL,
	"state" text DEFAULT 'open' NOT NULL,
	"replaced_by" bigint,
	"rev" integer DEFAULT 0 NOT NULL,
	"crew_id" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "decision_comment" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "decision_comment_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"decision_id" bigint NOT NULL,
	"crew_id" text NOT NULL,
	"body" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "deliverable" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "deliverable_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"project_id" text NOT NULL,
	"phase_id" text,
	"label" text NOT NULL,
	"url" text NOT NULL,
	"created_by" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "handover" (
	"project_id" text PRIMARY KEY NOT NULL,
	"letter" text DEFAULT '' NOT NULL,
	"doc_url" text,
	"sent_at" timestamp with time zone,
	"sent_by" text,
	"opened_at" timestamp with time zone,
	"quote" text DEFAULT '' NOT NULL,
	"quote_name" text DEFAULT '' NOT NULL,
	"quote_role" text DEFAULT '' NOT NULL,
	"quote_asked_at" timestamp with time zone,
	"quote_approved_at" timestamp with time zone,
	"rev" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "need_received" (
	"project_id" text NOT NULL,
	"need_id" text NOT NULL,
	"crew_id" text,
	"note" text DEFAULT '' NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "need_received_project_id_need_id_pk" PRIMARY KEY("project_id","need_id")
);
--> statement-breakpoint
CREATE TABLE "outside_cost" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "outside_cost_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"invoice_id" bigint NOT NULL,
	"label" text NOT NULL,
	"paise" bigint NOT NULL,
	"created_by" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "outside_cost_some" CHECK ("outside_cost"."paise" > 0)
);
--> statement-breakpoint
CREATE TABLE "payout" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "payout_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"referrer_id" text NOT NULL,
	"paise" bigint NOT NULL,
	"method" text NOT NULL,
	"reference" text NOT NULL,
	"paid_on" date NOT NULL,
	"recorded_by" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payout_some" CHECK ("payout"."paise" > 0)
);
--> statement-breakpoint
CREATE TABLE "phase_progress" (
	"project_id" text NOT NULL,
	"phase_id" text NOT NULL,
	"started_at" timestamp with time zone,
	"moved_to" date,
	"asked_at" timestamp with time zone,
	"asked_by" text,
	"approved_at" timestamp with time zone,
	"approved_by" text,
	"approved_crew" text,
	CONSTRAINT "phase_progress_project_id_phase_id_pk" PRIMARY KEY("project_id","phase_id"),
	CONSTRAINT "phase_approval_whole" CHECK (("phase_progress"."approved_at" is null) = ("phase_progress"."approved_by" is null))
);
--> statement-breakpoint
CREATE TABLE "referrer" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text,
	"client_id" text,
	"takes" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "social_post" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "social_post_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"channel" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"link" text DEFAULT '' NOT NULL,
	"state" text DEFAULT 'drafted' NOT NULL,
	"goes_on" date,
	"posted_url" text,
	"rev" integer DEFAULT 0 NOT NULL,
	"created_by" text NOT NULL,
	"approved_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "unsubscribe" (
	"email" text PRIMARY KEY NOT NULL,
	"broadcast_id" bigint,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "work_update" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "work_update_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"project_id" text NOT NULL,
	"phase_id" text,
	"health" text NOT NULL,
	"body" text NOT NULL,
	"moved_to" date,
	"crew_id" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"mailed_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "launched_on" date;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "waiting_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "held_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "referrer_id" text;--> statement-breakpoint
ALTER TABLE "application" ADD CONSTRAINT "application_owner_id_crew_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application_note" ADD CONSTRAINT "application_note_application_id_application_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."application"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application_note" ADD CONSTRAINT "application_note_crew_id_crew_id_fk" FOREIGN KEY ("crew_id") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation" ADD CONSTRAINT "automation_by_crew_id_fk" FOREIGN KEY ("by") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "broadcast" ADD CONSTRAINT "broadcast_created_by_crew_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "broadcast" ADD CONSTRAINT "broadcast_sent_by_crew_id_fk" FOREIGN KEY ("sent_by") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "change" ADD CONSTRAINT "change_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "change" ADD CONSTRAINT "change_message_id_message_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."message"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "change" ADD CONSTRAINT "change_created_by_crew_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "change" ADD CONSTRAINT "change_priced_by_crew_id_fk" FOREIGN KEY ("priced_by") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cost_line" ADD CONSTRAINT "cost_line_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cost_line" ADD CONSTRAINT "cost_line_created_by_crew_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision" ADD CONSTRAINT "decision_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision" ADD CONSTRAINT "decision_replaced_by_decision_id_fk" FOREIGN KEY ("replaced_by") REFERENCES "public"."decision"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision" ADD CONSTRAINT "decision_crew_id_crew_id_fk" FOREIGN KEY ("crew_id") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_comment" ADD CONSTRAINT "decision_comment_decision_id_decision_id_fk" FOREIGN KEY ("decision_id") REFERENCES "public"."decision"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_comment" ADD CONSTRAINT "decision_comment_crew_id_crew_id_fk" FOREIGN KEY ("crew_id") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deliverable" ADD CONSTRAINT "deliverable_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deliverable" ADD CONSTRAINT "deliverable_created_by_crew_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handover" ADD CONSTRAINT "handover_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handover" ADD CONSTRAINT "handover_sent_by_crew_id_fk" FOREIGN KEY ("sent_by") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "need_received" ADD CONSTRAINT "need_received_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "need_received" ADD CONSTRAINT "need_received_crew_id_crew_id_fk" FOREIGN KEY ("crew_id") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outside_cost" ADD CONSTRAINT "outside_cost_invoice_id_invoice_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoice"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outside_cost" ADD CONSTRAINT "outside_cost_created_by_crew_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payout" ADD CONSTRAINT "payout_referrer_id_referrer_id_fk" FOREIGN KEY ("referrer_id") REFERENCES "public"."referrer"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payout" ADD CONSTRAINT "payout_recorded_by_crew_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phase_progress" ADD CONSTRAINT "phase_progress_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phase_progress" ADD CONSTRAINT "phase_progress_asked_by_crew_id_fk" FOREIGN KEY ("asked_by") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phase_progress" ADD CONSTRAINT "phase_progress_approved_crew_crew_id_fk" FOREIGN KEY ("approved_crew") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referrer" ADD CONSTRAINT "referrer_client_id_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."client"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referrer" ADD CONSTRAINT "referrer_created_by_crew_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_post" ADD CONSTRAINT "social_post_created_by_crew_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_post" ADD CONSTRAINT "social_post_approved_by_crew_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unsubscribe" ADD CONSTRAINT "unsubscribe_broadcast_id_broadcast_id_fk" FOREIGN KEY ("broadcast_id") REFERENCES "public"."broadcast"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_update" ADD CONSTRAINT "work_update_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_update" ADD CONSTRAINT "work_update_crew_id_crew_id_fk" FOREIGN KEY ("crew_id") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "application_step" ON "application" USING btree ("step");--> statement-breakpoint
CREATE INDEX "application_note_of" ON "application_note" USING btree ("application_id");--> statement-breakpoint
CREATE INDEX "change_project" ON "change" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "check_run_name_at" ON "check_run" USING btree ("name","at");--> statement-breakpoint
CREATE INDEX "cost_line_project" ON "cost_line" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "decision_comment_of" ON "decision_comment" USING btree ("decision_id");--> statement-breakpoint
CREATE INDEX "deliverable_project" ON "deliverable" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "outside_cost_invoice" ON "outside_cost" USING btree ("invoice_id");--> statement-breakpoint
CREATE INDEX "payout_referrer" ON "payout" USING btree ("referrer_id");--> statement-breakpoint
CREATE INDEX "work_update_project_at" ON "work_update" USING btree ("project_id","at");--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_referrer_id_referrer_id_fk" FOREIGN KEY ("referrer_id") REFERENCES "public"."referrer"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "project_referrer" ON "project" USING btree ("referrer_id");--> statement-breakpoint
-- The clock starts today for whoever we are waiting on, however long ago that began: nobody is chased for the past.
UPDATE "project" SET "waiting_since" = now() WHERE "ball" = 'client';
