CREATE TYPE "public"."review_verdict" AS ENUM('match', 'reject');--> statement-breakpoint
ALTER TYPE "public"."ats" ADD VALUE 'workable';--> statement-breakpoint
ALTER TYPE "public"."ats" ADD VALUE 'smartrecruiters';--> statement-breakpoint
ALTER TYPE "public"."ats" ADD VALUE 'recruitee';--> statement-breakpoint
ALTER TABLE "candidates" ADD COLUMN "company_name" text;--> statement-breakpoint
ALTER TABLE "candidates" ADD COLUMN "detail" text;--> statement-breakpoint
ALTER TABLE "postings" ADD COLUMN "review_verdict" "review_verdict";--> statement-breakpoint
ALTER TABLE "postings" ADD COLUMN "review_note" text;--> statement-breakpoint
ALTER TABLE "postings" ADD COLUMN "reviewed_at" timestamp with time zone;