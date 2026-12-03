ALTER TABLE "applications" ADD COLUMN "reporting_year" integer;--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "reporting_department" varchar(150);
--> statement-breakpoint
UPDATE "applications" SET
  "reporting_year" = CASE WHEN "profile_snapshot"->>'graduation_year' ~ '^[0-9]{4}$' THEN ("profile_snapshot"->>'graduation_year')::integer ELSE NULL END,
  "reporting_department" = left("profile_snapshot"->>'department', 150)
WHERE "profile_snapshot" IS NOT NULL;
