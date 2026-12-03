ALTER TABLE "applications" ADD COLUMN "profile_snapshot" jsonb;--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "question_answers" jsonb;--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "resume_storage_key" varchar(64);--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "resume_filename" varchar(255);--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "resume_size" integer;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "application_questions" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "student_profiles" ADD COLUMN "student_roll_no" varchar(100);--> statement-breakpoint
ALTER TABLE "student_profiles" ADD COLUMN "student_id" varchar(100);--> statement-breakpoint
ALTER TABLE "student_profiles" ADD COLUMN "github_url" varchar(500);--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_resume_storage_key_key" UNIQUE("resume_storage_key");