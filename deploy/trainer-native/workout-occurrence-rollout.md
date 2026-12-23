# Workout occurrence identity: reviewed rollout and recovery

This is a migration, not a no-schema UI patch. One repeated physical workout template can occur multiple times in the same program week. Use the original ISO weekday (Monday=1 through Sunday=7), not the moved calendar date, as the occurrence key. Stored session IDs and result relations are never rewritten by the migration.

## Before rollout (only after owner authorizes production maintenance)

1. Verify exact reviewed source/build and all browser + SQL migration checks. Integrate date-specific rollover and move guards before promoting. The live API, week/Today views and history must deploy together. Verify current DB schema matches the migration baseline. Do not use `prisma db push` on production.
2. Have a verified recoverable database backup, separately controlled access and an exact pre-change release receipt. Rehearse migration and recovery against synthetic data before any live operation. Do not print row IDs, logs or secrets.
3. With workout writes stopped (including any legacy runner), preflight counts only, never merge/delete historical duplicates:
   ```sql
   SELECT count(*) AS duplicate_assigned_week_groups FROM (
     SELECT 1 FROM "WorkoutSession" WHERE "assignedWorkoutTemplateId" IS NOT NULL
     GROUP BY "programAssignmentId","assignedWorkoutTemplateId","weekNumber" HAVING count(*) > 1
   ) d;
   SELECT count(*) AS duplicate_source_week_groups FROM (
     SELECT 1 FROM "WorkoutSession" WHERE "workoutTemplateId" IS NOT NULL
     GROUP BY "programAssignmentId","workoutTemplateId","weekNumber" HAVING count(*) > 1
   ) d;
   ```
   Both must be zero. If nonzero, stop and review a preservation plan; there is no automatic deduplication/backfill. Verify old source unique index, session/result counts, and migration file SHA. Use the exact pinned SQL transaction, with its lock and statement timeouts. The legacy NULL records remain exactly NULL.
4. Do not let old runtime process workout writes during/after migration. Bring up the **new reader** with `TRAINER_WORKOUT_OCCURRENCE_WRITES_DISABLED=1` until the schema, read parity, health and release evidence pass. That flag blocks the log endpoint before any writes; it does not hide/read-write or delete anything. Then explicitly enable logging in the reviewed runtime, and record activation. Ensure no old service instance still handles requests.
5. Verify application health, current schema diff, session counts and result counts unchanged across the migration, and all authorizations. Do not write test logs into real clients. Synthetic staging browser runs exercise repeated days, legacy old-client requests, moves and history. Review the checked-in SQL fixture proving pre-existing source/assigned rows and result links survive.

## Recovery boundary

After migration, older code can still ignore the new column, but it cannot safely read or write independent occurrences; an unkeyed lookup would show the wrong session and could overwrite it. **Never automatically roll back to the old runtime after the first occurrence-specific write.** Emergency: pause workout logging via the new runtime flag while keeping the occurrence-aware reader live, then forward-fix on a compatible release. Keep the old release only as provenance and backup/recovery reference. Any database restore/revert requires explicit maintenance approval, verification that restoring won't discard more recent customer work, a verified backup and the exact reviewed recovery plan; never drop the new column/indexes to make an old build appear healthy.

No live database operation, maintenance mode, configuration or deployment was performed in this PR. Rollout requires its own reviewed authorization.
