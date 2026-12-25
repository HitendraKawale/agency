ALTER TABLE "crew" ADD COLUMN "role" text DEFAULT 'member' NOT NULL;--> statement-breakpoint
ALTER TABLE "crew" ADD COLUMN "can" text[] DEFAULT '{projects}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "crew" ADD COLUMN "removed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "crew_invite" ADD COLUMN "can" text[] DEFAULT '{projects}'::text[] NOT NULL;--> statement-breakpoint
-- The two founders decide what everyone else may do.
UPDATE "crew" SET "role" = 'admin' WHERE "id" IN ('aryan', 'hitendra');--> statement-breakpoint
-- Only an admin's invite works from now on. One already sent by someone else is still good, so an admin takes it over.
UPDATE "crew_invite" SET "invited_by" = 'aryan' WHERE "used_at" IS NULL AND "revoked_at" IS NULL AND "invited_by" NOT IN ('aryan', 'hitendra');
