CREATE TABLE "billing" (
	"client_id" text PRIMARY KEY NOT NULL,
	"name" text,
	"address" text,
	"email" text,
	"gstin" text,
	"vendor_code" text,
	"tds_pct" integer,
	"rev" integer DEFAULT 0 NOT NULL,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "business" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"legal_name" text NOT NULL,
	"trading_as" text NOT NULL,
	"address" text NOT NULL,
	"phone" text NOT NULL,
	"email" text NOT NULL,
	"account_name" text NOT NULL,
	"bank" text NOT NULL,
	"account" text NOT NULL,
	"ifsc" text NOT NULL,
	"upi" text NOT NULL,
	"due_days" integer DEFAULT 7 NOT NULL,
	"start_seq" integer DEFAULT 1 NOT NULL,
	"start_year" integer,
	"rev" integer DEFAULT 0 NOT NULL,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "business_one_row" CHECK ("business"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "invoice" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "invoice_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"project_id" text NOT NULL,
	"kind" text NOT NULL,
	"against_id" bigint,
	"title" text NOT NULL,
	"lines" jsonb NOT NULL,
	"payment_id" text,
	"note" text DEFAULT '' NOT NULL,
	"po_number" text,
	"due_days" integer NOT NULL,
	"rev" integer DEFAULT 0 NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"number" text,
	"year" integer,
	"seq" integer,
	"issued_on" date,
	"due_on" date,
	"issued_at" timestamp with time zone,
	"issued_by" text,
	"total_paise" bigint,
	"facts" jsonb,
	"pdf" "bytea",
	CONSTRAINT "invoice_number_unique" UNIQUE("number"),
	CONSTRAINT "invoice_series" UNIQUE("kind","year","seq"),
	CONSTRAINT "invoice_issued_whole" CHECK (num_nonnulls("invoice"."number", "invoice"."year", "invoice"."seq", "invoice"."issued_on", "invoice"."issued_at", "invoice"."issued_by", "invoice"."total_paise", "invoice"."facts", "invoice"."pdf") in (0, 9)),
	CONSTRAINT "invoice_credit_against" CHECK (("invoice"."kind" = 'credit') = ("invoice"."against_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "payment" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "payment_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"invoice_id" bigint NOT NULL,
	"received_paise" bigint NOT NULL,
	"tds_paise" bigint NOT NULL,
	"received_on" date NOT NULL,
	"method" text NOT NULL,
	"reference" text NOT NULL,
	"recorded_by" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_some" CHECK ("payment"."received_paise" >= 0 and "payment"."tds_paise" >= 0 and "payment"."received_paise" + "payment"."tds_paise" > 0)
);
--> statement-breakpoint
ALTER TABLE "audit" ALTER COLUMN "project_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "billing" ADD CONSTRAINT "billing_client_id_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."client"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing" ADD CONSTRAINT "billing_updated_by_crew_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business" ADD CONSTRAINT "business_updated_by_crew_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_against_id_invoice_id_fk" FOREIGN KEY ("against_id") REFERENCES "public"."invoice"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_created_by_crew_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_issued_by_crew_id_fk" FOREIGN KEY ("issued_by") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_invoice_id_invoice_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoice"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_recorded_by_crew_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."crew"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "invoice_project" ON "invoice" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "invoice_against" ON "invoice" USING btree ("against_id");--> statement-breakpoint
CREATE INDEX "payment_invoice" ON "payment" USING btree ("invoice_id");