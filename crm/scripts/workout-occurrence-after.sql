-- Synthetic checks only: both historic logs survive as distinct original IDs
-- and retain result relations; both physical occurrence key types permit two
-- weekday rows and reject duplicate day writes and invalid weekdays.
BEGIN;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM "WorkoutSession" s JOIN "WorkoutExerciseResult" r ON r."workoutSessionId"=s.id WHERE s.id='occ-migrate-legacy-source' AND s."sourceDayNumber" IS NULL AND s.status='COMPLETED' AND s.notes='source preserved' AND r.id='occ-migrate-result-source' AND r."actualReps"='8') THEN RAISE EXCEPTION 'legacy source/result changed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM "WorkoutSession" s JOIN "WorkoutExerciseResult" r ON r."workoutSessionId"=s.id WHERE s.id='occ-migrate-legacy-assigned' AND s."sourceDayNumber" IS NULL AND s.status='IN_PROGRESS' AND s.notes='assigned preserved' AND r.id='occ-migrate-result-assigned' AND r."actualReps"='9') THEN RAISE EXCEPTION 'legacy assigned/result changed'; END IF;
END $$;
INSERT INTO "WorkoutSession"("id","programAssignmentId","workoutTemplateId","weekNumber","sourceDayNumber","updatedAt") VALUES ('occ-migrate-day1','occ-migrate-assignment','occ-migrate-source',1,1,NOW()),('occ-migrate-day4','occ-migrate-assignment','occ-migrate-source',1,4,NOW());
INSERT INTO "WorkoutSession"("id","programAssignmentId","assignedWorkoutTemplateId","weekNumber","sourceDayNumber","updatedAt") VALUES ('occ-migrate-day2','occ-migrate-assignment','occ-migrate-assigned',1,2,NOW()),('occ-migrate-day5','occ-migrate-assignment','occ-migrate-assigned',1,5,NOW());
DO $$ BEGIN
 BEGIN INSERT INTO "WorkoutSession"("id","programAssignmentId","workoutTemplateId","weekNumber","sourceDayNumber","updatedAt") VALUES ('occ-migrate-dupe','occ-migrate-assignment','occ-migrate-source',1,1,NOW()); RAISE EXCEPTION 'duplicate source occurrence accepted'; EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN INSERT INTO "WorkoutSession"("id","programAssignmentId","assignedWorkoutTemplateId","weekNumber","sourceDayNumber","updatedAt") VALUES ('occ-migrate-dupe','occ-migrate-assignment','occ-migrate-assigned',1,2,NOW()); RAISE EXCEPTION 'duplicate assigned occurrence accepted'; EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN INSERT INTO "WorkoutSession"("id","programAssignmentId","assignedWorkoutTemplateId","weekNumber","updatedAt") VALUES ('occ-migrate-dupe','occ-migrate-assignment','occ-migrate-assigned',1,NOW()); RAISE EXCEPTION 'duplicate assigned legacy accepted'; EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN INSERT INTO "WorkoutSession"("id","programAssignmentId","workoutTemplateId","weekNumber","updatedAt") VALUES ('occ-migrate-dupe','occ-migrate-assignment','occ-migrate-source',1,NOW()); RAISE EXCEPTION 'duplicate source legacy accepted'; EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN INSERT INTO "WorkoutSession"("id","programAssignmentId","assignedWorkoutTemplateId","weekNumber","sourceDayNumber","updatedAt") VALUES ('occ-migrate-invalid','occ-migrate-assignment','occ-migrate-assigned',1,8,NOW()); RAISE EXCEPTION 'invalid weekday accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
DELETE FROM "WorkoutExerciseResult" WHERE "id" IN ('occ-migrate-result-source','occ-migrate-result-assigned');
DELETE FROM "WorkoutSession" WHERE "programAssignmentId"='occ-migrate-assignment';
DELETE FROM "ProgramAssignment" WHERE "id"='occ-migrate-assignment';
DELETE FROM "Program" WHERE "id"='occ-migrate-program';
DELETE FROM "Client" WHERE "id"='occ-migrate-client';
DELETE FROM "User" WHERE "id"='occ-migrate-user';
DELETE FROM "Organization" WHERE "id"='occ-migrate-org';
COMMIT;
