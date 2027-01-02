CREATE TABLE "project_doc" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "project_doc_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"project_id" text NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"rev" integer DEFAULT 0 NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "attachment" ADD COLUMN "doc_id" bigint;--> statement-breakpoint
ALTER TABLE "project_doc" ADD CONSTRAINT "project_doc_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_doc" ADD CONSTRAINT "project_doc_created_by_crew_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_doc" ADD CONSTRAINT "project_doc_updated_by_crew_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "project_doc_project" ON "project_doc" USING btree ("project_id");--> statement-breakpoint
ALTER TABLE "attachment" ADD CONSTRAINT "attachment_doc_id_project_doc_id_fk" FOREIGN KEY ("doc_id") REFERENCES "public"."project_doc"("id") ON DELETE no action ON UPDATE no action;