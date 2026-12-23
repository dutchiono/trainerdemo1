-- Preserve all existing rows and result foreign keys. Legacy NULL means that
-- the original source weekday is unknown; never manufacture historical days.
-- Replacing the legacy key changes old-writer behavior: forward fix only after
-- the first occurrence-specific write, unless writes are paused and verified.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '20s';
ALTER TABLE "WorkoutSession" ADD COLUMN "sourceDayNumber" INTEGER;
ALTER TABLE "WorkoutSession" ADD CONSTRAINT "WorkoutSession_source_day_range" CHECK ("sourceDayNumber" BETWEEN 1 AND 7);
CREATE UNIQUE INDEX "WorkoutSession_source_occurrence_key" ON "WorkoutSession"("programAssignmentId","workoutTemplateId","weekNumber","sourceDayNumber");
CREATE UNIQUE INDEX "WorkoutSession_assigned_occurrence_key" ON "WorkoutSession"("programAssignmentId","assignedWorkoutTemplateId","weekNumber","sourceDayNumber");
-- Preserve old source uniqueness for unattributed rows and enforce the same
-- invariant for assigned legacy rows. If old assigned duplicates exist, abort
-- this entire transaction; never delete or merge historical data implicitly.
CREATE UNIQUE INDEX "WorkoutSession_source_legacy_key" ON "WorkoutSession"("programAssignmentId","workoutTemplateId","weekNumber") WHERE "sourceDayNumber" IS NULL AND "workoutTemplateId" IS NOT NULL;
CREATE UNIQUE INDEX "WorkoutSession_assigned_legacy_key" ON "WorkoutSession"("programAssignmentId","assignedWorkoutTemplateId","weekNumber") WHERE "sourceDayNumber" IS NULL AND "assignedWorkoutTemplateId" IS NOT NULL;
DROP INDEX "WorkoutSession_programAssignmentId_workoutTemplateId_weekNu_key";
COMMIT;
