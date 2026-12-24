CREATE TABLE "crew_invite" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "crew_invite_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"token_hash" text NOT NULL,
	"title" text,
	"invited_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"claimed_name" text,
	"claimed_title" text,
	"claimed_city" text,
	"claimed_pass" text,
	"claimed_email" text,
	"used_at" timestamp with time zone,
	"crew_id" text,
	CONSTRAINT "crew_invite_tokenHash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "crew" ADD COLUMN "title" text;--> statement-breakpoint
ALTER TABLE "crew" ADD COLUMN "city" text;--> statement-breakpoint
ALTER TABLE "crew" ADD COLUMN "pass" text;--> statement-breakpoint
ALTER TABLE "crew_invite" ADD CONSTRAINT "crew_invite_invited_by_crew_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crew_invite" ADD CONSTRAINT "crew_invite_crew_id_crew_id_fk" FOREIGN KEY ("crew_id") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "crew_invite_claimed_email" ON "crew_invite" USING btree ("claimed_email");