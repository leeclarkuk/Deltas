CREATE TYPE "public"."ats" AS ENUM('greenhouse', 'lever', 'ashby');--> statement-breakpoint
CREATE TYPE "public"."board_status" AS ENUM('active', 'failing', 'disabled');--> statement-breakpoint
CREATE TYPE "public"."match_verdict" AS ENUM('match', 'maybe');--> statement-breakpoint
CREATE TABLE "boards" (
	"id" serial PRIMARY KEY NOT NULL,
	"company_id" integer NOT NULL,
	"ats" "ats" NOT NULL,
	"slug" text NOT NULL,
	"status" "board_status" DEFAULT 'active' NOT NULL,
	"last_ingested_at" timestamp with time zone,
	"last_ok_at" timestamp with time zone,
	"last_error" text,
	"consecutive_failures" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "candidates" (
	"id" serial PRIMARY KEY NOT NULL,
	"ats" "ats" NOT NULL,
	"slug" text NOT NULL,
	"source" text NOT NULL,
	"found_at" timestamp with time zone DEFAULT now() NOT NULL,
	"verified_at" timestamp with time zone,
	"outcome" text
);
--> statement-breakpoint
CREATE TABLE "companies" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"website" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "postings" (
	"id" serial PRIMARY KEY NOT NULL,
	"board_id" integer NOT NULL,
	"external_id" text NOT NULL,
	"title" text NOT NULL,
	"locations" text[] DEFAULT '{}'::text[] NOT NULL,
	"remote" boolean DEFAULT false NOT NULL,
	"workplace_type" text,
	"department" text,
	"description_html" text DEFAULT '' NOT NULL,
	"posting_url" text NOT NULL,
	"apply_url" text NOT NULL,
	"posted_at" timestamp with time zone,
	"salary_min" integer,
	"salary_max" integer,
	"salary_currency" text,
	"salary_interval" text,
	"language" text,
	"match_verdict" "match_verdict" NOT NULL,
	"match_score" real NOT NULL,
	"match_reasons" text[] DEFAULT '{}'::text[] NOT NULL,
	"first_seen" timestamp with time zone NOT NULL,
	"last_seen" timestamp with time zone NOT NULL,
	"missed_runs" integer DEFAULT 0 NOT NULL,
	"closed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "rejected_boards" (
	"id" serial PRIMARY KEY NOT NULL,
	"ats" "ats" NOT NULL,
	"slug" text NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "boards" ADD CONSTRAINT "boards_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "postings" ADD CONSTRAINT "postings_board_id_boards_id_fk" FOREIGN KEY ("board_id") REFERENCES "public"."boards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "boards_ats_slug_idx" ON "boards" USING btree ("ats",lower("slug"));--> statement-breakpoint
CREATE UNIQUE INDEX "candidates_ats_slug_idx" ON "candidates" USING btree ("ats",lower("slug"));--> statement-breakpoint
CREATE UNIQUE INDEX "companies_name_lower_idx" ON "companies" USING btree (lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "postings_board_external_idx" ON "postings" USING btree ("board_id","external_id");--> statement-breakpoint
CREATE INDEX "postings_open_idx" ON "postings" USING btree ("match_verdict","closed_at");--> statement-breakpoint
CREATE UNIQUE INDEX "rejected_ats_slug_idx" ON "rejected_boards" USING btree ("ats",lower("slug"));