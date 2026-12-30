CREATE TABLE "card" (
	"hash" text PRIMARY KEY NOT NULL,
	"png" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "crew" ADD COLUMN "card" text;--> statement-breakpoint
ALTER TABLE "crew" ADD CONSTRAINT "crew_card_card_hash_fk" FOREIGN KEY ("card") REFERENCES "public"."card"("hash") ON DELETE no action ON UPDATE no action;