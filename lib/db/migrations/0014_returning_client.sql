CREATE TABLE "icon" (
	"hash" text PRIMARY KEY NOT NULL,
	"png" "bytea" NOT NULL,
	"mail" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "icon" text;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "icon_source" text;--> statement-breakpoint
ALTER TABLE "request" ADD COLUMN "chosen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_icon_icon_hash_fk" FOREIGN KEY ("icon") REFERENCES "public"."icon"("hash") ON DELETE no action ON UPDATE no action;