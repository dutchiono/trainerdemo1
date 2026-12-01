# Trainer workbook audit

Source: `Copy of DWC Template_v1` (`1DTPBG47-BaMy5z_N-5PEm2-bCgIlSRy_b0Wy9Y4vlhY`)

Audit date: 2026-11-30
Workbook timezone: `America/New_York`

This document maps the trainer's current workbook into application concepts. It is a design record, not an import of the athlete's private values.

## Current product fit

The CRM has a useful business shell: organizations, users and roles, clients, program assignments, generic routines, calendar events, onboarding/check-ins, billing, and Stripe plumbing. It does **not** yet reproduce the workbook's main job.

Estimated completeness by surface:

| Surface | Current fit | Reason |
| --- | ---: | --- |
| Business operations | 65% | Auth, client records, team, scheduling, invoices and payment links exist. |
| Onboarding/check-ins | 55% | Interactive expectations, weekly reflection and athlete goals now exist; daily tracking and coach review workflow do not. |
| Workout programming | 10% | Generic `Program`, `Routine`, and `RoutineItem` records exist, but there is no exercise library, prescription editor, workout delivery, set logging, or progression history. |
| Nutrition | 5% | Weekly check-in captures a few numbers. Calculator, phases, macro schedule, meal construction, food database and supplement schedule are absent. |
| Workbook migration | 0% | No staged importer, source provenance, validation report, or reconciliation interface exists. |

Overall, the app is roughly **20–25% of the complete product represented by this workbook**. The shell is usable; the core coaching dataflow is not built yet.

## Workbook inventory

| Tab | Role in the system | Observed structure |
| --- | --- | --- |
| `OVERVIEW` | Athlete/phase summary and training vocabulary | Athlete name, phase, phase overview/goal, four-week seven-day focus matrix, focus definitions, intensity definitions, nutrition guidance. |
| `TRAINING PROGRAM - PH1 WK1` | Prescribed workout plan | Day/session focus plus movement, sets, reps, RIR/RPE/weight, intensity, rest, cues and intent. |
| `ATHLETE DASHBOARD` | Daily athlete inputs and weekly rollups | Sunday–Saturday macro actuals, steps, breathwork, walks, sunlight and body weight; averages/counts in the final column. |
| `MEAL PLAN` | Meal composition | Six meals, up to four foods per meal, quantity/unit, calculated calories/macros, targets, remaining ratios and variance. |
| `SUPPLEMENT SCHEDULE` | Timed supplement prescription | Timing group, supplement, dosage, notes and source link. |
| `NUTRITION SCHEDULE & STATS` | Weekly nutrition phase and weight trajectory | Week/date, macro targets, phase, exercise calories, projected weight, actual check-in weight and variance. |
| `Input Calculator & Macro Output` | Nutrition calculation engine | Weight/body-fat inputs, loss/growth targets, energy assumptions, deficit/refeed/growth macro outputs and per-meal targets. |
| `APPENDIX / FAQ` | Static athlete education | Current content covers seasoning rules. |
| `MEAL PLAN OVERVIEW` | Current target versus planned meals | Pulls the active weekly target and compares it with meal-plan totals. |
| `Exercise Listing` | Exercise reference catalog | 409 entries with name, optional notes and video URL. |
| `Food & Supplement Listing` | Nutrition reference catalogs | 150 complete food records and 63 supplements with source URLs. Hidden in the workbook UI. |

## Training dataflow (first implementation priority)

```text
OVERVIEW
  ├─ phase and four-week day/focus schedule
  ├─ session-focus vocabulary
  └─ intensity vocabulary
          ↓ lookups
TRAINING PROGRAM
  └─ session → ordered exercise prescriptions
          ↓ should link, but currently does not
EXERCISE LISTING
  └─ canonical exercise → notes/video
          ↓ future app delivery
ATHLETE WORKOUT INSTANCE
  └─ performed sets, load, reps, RPE/RIR, pain, notes, completion
```

### Session-focus vocabulary

- `PRACTICE`: retrain movement patterns; quality over load; purpose is skill acquisition.
- `CONDITION`: system-wide work; purpose is work capacity/athleticism.
- `STRENGTH`: higher-intensity exposure; purpose is progressive overload.
- `RECOVER`: enjoyable recovery; purpose is fatigue management.
- `Rest` also appears in the overview schedule and must be represented explicitly.

### Intensity vocabulary

- `REGENERATE`
- `BUILD`
- `REFINE`
- `PERFORM`
- `GRIT`
- `ANALYZE`

The definitions belong to the organization and should be editable. They are not exercise records.

### Exercise prescription fields

The workbook's minimum prescription is:

- ordered movement
- sets
- reps (including ranges and text variants)
- RIR, RPE, or weight target
- intensity classification and derived description
- rest duration
- execution cues
- coaching intent

The app also needs athlete results, which the workbook does not currently model:

- actual sets/reps/load
- actual RPE/RIR
- completed/skipped/substituted status
- pain/irritation during and after
- athlete note and coach response
- timestamps and progression history

### Critical exercise-link problem

The workout tab uses free-text movement labels. The exercise catalog contains 409 named records, but none of the 22 distinct prescribed labels match a catalog name exactly after basic normalization. Some are obvious near-matches (`AB WHEEL ROLLOUT` versus `Ab Wheel Roll Out`; `BARBELL SQUAT` versus several squat variants), while others are composites or trainer-specific concepts (`PT WARMUP`, `PRIMARY PRESS`, `SHOULDERS & ARMS.... SORT OF`).

Do not auto-link these silently. Import them into a reconciliation queue where the trainer can:

1. select a canonical exercise;
2. create a new exercise;
3. define a reusable circuit/composite; or
4. preserve the phrase as a one-off prescription.

The accepted wording becomes an `ExerciseAlias` for future imports.

## Nutrition dataflow (second implementation priority)

```text
INPUT CALCULATOR
  ├─ athlete inputs and versioned assumptions
  └─ deficit / refeed-maintenance / growth macro outputs
          ↓ selected per week
NUTRITION SCHEDULE & STATS
  ├─ weekly phase and macro targets
  ├─ projected weight trajectory
  └─ actual check-in weight and variance
          ↓ active weekly target
MEAL PLAN OVERVIEW
          ↓ compare
MEAL PLAN ← FOOD CATALOG
  └─ meals → food portions → calculated macros

SUPPLEMENT CATALOG → SUPPLEMENT SCHEDULE
```

### Calculator assumptions observed

- maintenance estimate uses `12 × body weight`;
- pounds/kilograms use `2.205`;
- energy per kilogram uses `7,700 kcal`;
- deficit and growth combine planned diet calories with exercise calories;
- protein/carbohydrate use 4 kcal/g and fat uses 9 kcal/g;
- three phase outputs are produced: deficit, refeed/maintenance, and growth;
- macros are divided into a configurable meal count (currently four in the calculator, despite six meal slots in the meal planner).

These must be implemented as a versioned calculation service with unit tests and recorded assumptions. They must not be copied into scattered UI formulas.

### Meal model observed

- six named meal slots;
- four food lines per meal;
- food quantity scales a reference serving;
- unit and cooked/raw/dry state come from the food catalog;
- calories are recalculated from macro grams;
- each meal has target, actual, remaining percentage and absolute variance;
- daily plan totals are compared with the active weekly macro target.

### Daily athlete tracker observed

- protein, carbohydrate and fat actuals;
- derived calories;
- steps;
- meditation/breathwork completion;
- 10-minute walks;
- intentional sunlight;
- body weight;
- weekly mean for numeric inputs and completion count for habits.

The app should store daily facts and calculate weekly summaries on demand. A weekly summary may be snapshotted when a coach reviews it, but it should not replace the daily records.

## Recommended relational model

### Workout core

- `TrainingPhase`: client/program phase, start/end, overview, goal, status.
- `TrainingWeek`: phase week number and date range.
- `SessionFocusDefinition`: organization-owned name, intent and purpose.
- `IntensityDefinition`: organization-owned name, intent and purpose.
- `WorkoutTemplate`: reusable session identity and focus.
- `WorkoutTemplateExercise`: ordered prescription with sets/reps/load target, RIR/RPE, rest, cues, intent and intensity.
- `Exercise`: canonical organization/global exercise, notes and media.
- `ExerciseAlias`: import/name reconciliation.
- `WorkoutAssignment`: client, scheduled date and source program/week.
- `WorkoutExecution`: athlete session status, start/end and session notes.
- `SetLog`: actual reps/load/RPE/RIR, pain and completion.

### Tracking and nutrition

- `DailyAthleteMetric`: client/date plus macros, steps, habits and body weight.
- `NutritionCalculation`: immutable input/assumption/output snapshot with formula version.
- `NutritionPhase`: deficit, maintenance/refeed or growth.
- `WeeklyNutritionTarget`: week/date, phase, macros, exercise calories and projected weight.
- `Food`: serving quantity/unit/state and calories/macros.
- `MealPlanVersion`: effective dates and linked weekly target/calculation.
- `Meal`: ordered slot within a plan.
- `MealItem`: food, quantity and calculated nutrition snapshot.
- `Supplement`: name, benefits and source URL.
- `SupplementScheduleItem`: client/plan, timing group, supplement, dose, notes and status.
- `WeeklyCoachReview`: freezes the rollup and coach response without destroying daily facts.

## Import architecture

Do not import directly into production tables. Use a staged, repeatable pipeline.

1. **Snapshot**: record spreadsheet ID, revision, sheet ID, range and import timestamp. Do not commit private athlete values to Git.
2. **Parse**: convert cells into typed staging rows while retaining source coordinates.
3. **Validate**: check required fields, units, formulas, duplicates, broken references and unsupported values.
4. **Reconcile**: require human decisions for exercise aliases, composite movements, units and ambiguous dates.
5. **Preview**: show exact create/update/skip totals before any write.
6. **Commit atomically**: write one approved import batch in a transaction.
7. **Verify**: compare workbook totals and representative calculations with app results.
8. **Rollback**: every created record carries an import-batch ID so an unaccepted batch can be reversed safely.

Recommended import order:

1. focus and intensity definitions;
2. exercise, food and supplement catalogs;
3. client/phase metadata;
4. training weeks, sessions and prescriptions;
5. nutrition calculation inputs and weekly targets;
6. meal plan and supplement schedule;
7. daily tracker history.

## Workbook risks that must not be copied blindly

- The prescribed workout labels are not linked to the exercise catalog.
- `SUPPLEMENT SCHEDULE` source formulas reference a sheet named `Nutrition Database`, but no sheet with that title exists in the workbook metadata. Source cells currently have formulas but no effective value.
- Empty athlete-dashboard weeks show `#DIV/0!` in macro, steps and body-weight averages. The app should return “no data,” not an error.
- The nutrition schedule produces `#DIV/0!` for weekly percentage changes when prior actual weight is blank/zero.
- The calculator contains the note “NEED TO FIGURE OUT HOW TO REVERSE WITH NEW WEIGHT”; this logic is not settled and needs trainer confirmation.
- The calculator defaults to four meals while the meal plan exposes six slots.
- The meal-plan overview contains a duplicated carbohydrate reference in its displayed formula at `D20`; the calorie-side formula at `E20` uses the expected Meal 6 reference. Treat this as a workbook bug to confirm.
- Several nutrition schedule cells contain hard-coded actuals/overrides among otherwise formula-driven columns. Import must distinguish manual input from derived output.
- Supplement doses are coaching/health data. The application may store and display trainer-approved prescriptions, but should not infer dosage or make medical claims.

## Acceptance gates before implementation

1. Trainer confirms whether the exercise catalog or the workout wording is authoritative when they conflict.
2. Trainer identifies which workout entries are composites/circuits versus single exercises.
3. Trainer confirms whether four or six meals is the intended planning model.
4. Trainer confirms the exact deficit/growth recalculation rule when body weight changes.
5. Trainer confirms whether daily macro entry is required when a prescribed meal plan is followed.
6. Trainer confirms supplement schedule ownership and whether athletes can mark doses complete.
7. A golden athlete fixture is selected. App calculations must match the workbook for that fixture before migration.

Only after these gates should the production schema be expanded and the importer allowed to write.
