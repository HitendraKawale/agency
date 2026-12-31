CREATE TABLE "referral_cut" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "referral_cut_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"referrer_id" text NOT NULL,
	"project_id" text NOT NULL,
	"pct" integer NOT NULL,
	"from_on" date,
	"created_by" text,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "referral_cut_pct" CHECK ("referral_cut"."pct" between 0 and 100)
);
--> statement-breakpoint
CREATE TABLE "referrer_link" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "referrer_link_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"referrer_id" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"claimed_email" text,
	"used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "referral_scope" text DEFAULT 'client' NOT NULL;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "credited_from" date;--> statement-breakpoint
ALTER TABLE "referral_cut" ADD CONSTRAINT "referral_cut_referrer_id_referrer_id_fk" FOREIGN KEY ("referrer_id") REFERENCES "public"."referrer"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_cut" ADD CONSTRAINT "referral_cut_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_cut" ADD CONSTRAINT "referral_cut_created_by_crew_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referrer_link" ADD CONSTRAINT "referrer_link_referrer_id_referrer_id_fk" FOREIGN KEY ("referrer_id") REFERENCES "public"."referrer"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referrer_link" ADD CONSTRAINT "referrer_link_created_by_crew_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "referral_cut_referrer" ON "referral_cut" USING btree ("referrer_id");--> statement-breakpoint
CREATE INDEX "referrer_link_referrer" ON "referrer_link" USING btree ("referrer_id");