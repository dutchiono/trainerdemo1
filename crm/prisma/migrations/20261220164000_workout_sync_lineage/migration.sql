-- Additive only. Existing source IDs and unrestricted weekly schedules remain valid.
ALTER TABLE "WorkoutTemplate" ADD COLUMN "logicalId" TEXT;
ALTER TABLE "WorkoutTemplateExercise" ADD COLUMN "logicalId" TEXT;
ALTER TABLE "AssignedWorkoutTemplate" ADD COLUMN "scheduleDayCoverage" JSONB;
