-- Additive only. Existing source IDs and unrestricted weekly schedules remain valid.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '20s';
ALTER TABLE "WorkoutTemplate" ADD COLUMN "logicalId" TEXT;
ALTER TABLE "WorkoutTemplateExercise" ADD COLUMN "logicalId" TEXT;
ALTER TABLE "AssignedWorkoutTemplate" ADD COLUMN "scheduleDayCoverage" JSONB;
COMMIT;
