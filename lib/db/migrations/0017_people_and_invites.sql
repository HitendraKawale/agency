CREATE TABLE "person" (
	"email" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"photo" text,
	"pass" text,
	"welcomed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "photo" (
	"hash" text PRIMARY KEY NOT NULL,
	"jpg" "bytea" NOT NULL,
	"mail" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "referral_invite" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "referral_invite_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"invited_by" text NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"answer" text,
	"answered_by" text,
	"answered_at" timestamp with time zone,
	"referrer_id" text
);
--> statement-breakpoint
ALTER TABLE "person" ADD CONSTRAINT "person_photo_photo_hash_fk" FOREIGN KEY ("photo") REFERENCES "public"."photo"("hash") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_invite" ADD CONSTRAINT "referral_invite_invited_by_referrer_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."referrer"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_invite" ADD CONSTRAINT "referral_invite_answered_by_crew_id_fk" FOREIGN KEY ("answered_by") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_invite" ADD CONSTRAINT "referral_invite_referrer_id_referrer_id_fk" FOREIGN KEY ("referrer_id") REFERENCES "public"."referrer"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "referral_invite_by" ON "referral_invite" USING btree ("invited_by");