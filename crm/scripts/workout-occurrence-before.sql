-- Synthetic only. Executed against exact baseline before the migration.
BEGIN;
INSERT INTO "Organization"("id","name","slug","updatedAt") VALUES ('occ-migrate-org','Occurrence migration','occ-migrate-fixture',NOW());
INSERT INTO "User"("id","organizationId","email","name","passwordHash","updatedAt") VALUES ('occ-migrate-user','occ-migrate-org','migration@example.test','Fixture','synthetic',NOW());
INSERT INTO "Client"("id","organizationId","firstName","lastName","updatedAt") VALUES ('occ-migrate-client','occ-migrate-org','Migration','Fixture',NOW());
INSERT INTO "Program"("id","organizationId","createdById","name","updatedAt") VALUES ('occ-migrate-program','occ-migrate-org','occ-migrate-user','Fixture',NOW());
INSERT INTO "ProgramAssignment"("id","programId","clientId","assignedById","startsOn","updatedAt") VALUES ('occ-migrate-assignment','occ-migrate-program','occ-migrate-client','occ-migrate-user','2026-11-01',NOW());
INSERT INTO "WorkoutPlanRevision"("id","programId","revisionKey","phaseName") VALUES ('occ-migrate-revision','occ-migrate-program','fixture','Fixture');
INSERT INTO "WorkoutTemplate"("id","revisionId","name","dayLabel","scheduledDays","sessionFocus") VALUES ('occ-migrate-source','occ-migrate-revision','Fixture','Mon + Thu',ARRAY[1,4],'Full Body');
INSERT INTO "WorkoutTemplateExercise"("id","workoutTemplateId","movement") VALUES ('occ-migrate-exercise','occ-migrate-source','Fixture exercise');
INSERT INTO "AssignedWorkoutTemplate"("id","programAssignmentId","phaseName","name","dayLabel","scheduledDays","sessionFocus","updatedAt") VALUES ('occ-migrate-assigned','occ-migrate-assignment','Fixture','Fixture','Tue + Fri',ARRAY[2,5],'Full Body',NOW());
INSERT INTO "AssignedWorkoutExercise"("id","assignedTemplateId","movement") VALUES ('occ-migrate-assigned-exercise','occ-migrate-assigned','Fixture exercise');
INSERT INTO "WorkoutSession"("id","programAssignmentId","workoutTemplateId","weekNumber","status","notes","updatedAt") VALUES ('occ-migrate-legacy-source','occ-migrate-assignment','occ-migrate-source',1,'COMPLETED','source preserved',NOW());
INSERT INTO "WorkoutSession"("id","programAssignmentId","assignedWorkoutTemplateId","weekNumber","status","notes","updatedAt") VALUES ('occ-migrate-legacy-assigned','occ-migrate-assignment','occ-migrate-assigned',1,'IN_PROGRESS','assigned preserved',NOW());
INSERT INTO "WorkoutExerciseResult"("id","workoutSessionId","workoutExerciseId","actualReps","updatedAt") VALUES ('occ-migrate-result-source','occ-migrate-legacy-source','occ-migrate-exercise','8',NOW());
INSERT INTO "WorkoutExerciseResult"("id","workoutSessionId","assignedWorkoutExerciseId","actualReps","updatedAt") VALUES ('occ-migrate-result-assigned','occ-migrate-legacy-assigned','occ-migrate-assigned-exercise','9',NOW());
COMMIT;
