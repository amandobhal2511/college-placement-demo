CREATE INDEX "applications_job_status_idx" ON "applications" ("job_id","status");--> statement-breakpoint
CREATE INDEX "email_outbox_delivery_idx" ON "email_outbox" ("status","available_at");--> statement-breakpoint
CREATE INDEX "interviews_status_time_idx" ON "interviews" ("status","starts_at");--> statement-breakpoint
CREATE INDEX "jobs_admin_status_idx" ON "jobs" ("admin_id","status");