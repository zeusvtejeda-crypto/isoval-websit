ALTER TABLE "exercises" ADD COLUMN "images" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "routine_days" ADD COLUMN "note" text DEFAULT '' NOT NULL;