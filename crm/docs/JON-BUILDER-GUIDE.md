# Jon's Builder Guide

This guide is for improving JMDeLoCoaching with Claude without changing the live client app before the work is reviewed.

## The four GitHub words you need

- **Branch:** a safe copy where you and Claude make one focused change.
- **Commit:** a named checkpoint containing the files changed so far.
- **Pull request (PR):** the page where you ask Miono to review that branch.
- **Merge:** accepting a reviewed PR into the live release branch (`dot/trainer-pilot-activation`). A merge is not the same as deploying it.

## Start every Claude session this way

1. Open the repository: [dutchiono/trainerdemo1](https://github.com/dutchiono/trainerdemo1).
2. Tell Claude: “Read `CLAUDE.md` and `crm/docs/JON-BUILDER-GUIDE.md` completely before changing anything.”
3. Describe one change. Include the page, the exact words or calculation, and a screenshot when appearance matters.
4. Ask Claude to create a branch named `jon/<short-description>`.

Example:

> Read CLAUDE.md first. Create `jon/nutrition-meal-timing`. On the client nutrition view, add a pre-workout and post-workout timing label. Do not change production or server configuration. Run the required checks and open a PR when it is ready.

## Before the PR

Claude must show you:

- the files changed;
- what the change does in ordinary language;
- the real test, lint, typecheck, and build results;
- anything it could not verify;
- screenshots for visual changes.

## Review on staging

CI exercises the PR against a disposable database and synthetic coach and athlete accounts. Do not assume every PR is automatically deployed to staging; ask Miono for the verified test build if a separate staging preview is needed. Real clients are not test fixtures.

Check both desktop and phone. Test the exact workflow you changed. Leave a note on the PR if anything is wrong; Claude can update the same branch and the staging site will refresh.

## Production

Do not SSH to production. Do not paste production credentials into Claude. Do not ask Claude to bypass a failed check.

Miono reviews the PR and its exact passing checks, packages the reviewed merge commit, and deploys through the protected release process to [delocotraining.miono.live](https://delocotraining.miono.live). A green check or merge alone does not mean it is live.

## Checking the data with Claude

Open [Insights](https://delocotraining.miono.live/insights) while signed in. The workspace-scoped read-only data browser lets an authorized owner/admin inspect coaching records, templates, assignment history and links between them. It is not an unrestricted SQL console and cannot change production data.

If the result shows that the app does not match the coaching workflow, open [Builder dashboard](https://delocotraining.miono.live/builder), add the client/program/record ID, describe expected versus actual behavior, and save the note. The note remains in the CRM for Miono even when no GitHub issue is opened.

## Coaching workflow acceptance

- One shared sign-in: [DeLoCo sign-in](https://delocotraining.miono.live/login). Login role determines the workspace. Athletes register with their own verified email and password, without any trainer invitation code in public mode. A new lead is not assigned a coach or program automatically.
- On **Clients → athlete**, manage the coach and assign workout, nutrition and habit templates independently or together. Choose the effective date; new program weeks start Sunday, end Saturday, and the start date may be backdated. A subsequent program can be scheduled without discarding earlier work.
- Client-specific edits belong below the assigned plan, not in a duplicate template. Template edits are meant to flow downstream to linked assignments on eligible dates. Personal overrides, logged dates and historical records must stay intact. A save must either update eligible assignments or clearly explain its limits; never silently claim a complete sync.
- Personal nutrition values take precedence where overridden; inherited fields continue to follow the template. Today's coach readout must agree with the athlete's Today view. Historical logs must retain the recorded target and actual.
- The athlete's **Today** and **Coaching** views must agree with the schedule, including independent pillars, upcoming appointments and daily logging. A workout completed on one day must not complete another occurrence. Test a program that starts midweek and a next program that begins midweek, not only a full Monday-to-Sunday fixture.
- The **You** page contains install and notification settings. An active athlete must explicitly enable reminders on each device; preview is not an athlete login. The coach can use Insights to view reminder attempts, opens and later completions. Help is a normal page control, not a floating overlay.
- Test owners/admins use **Test accounts** for marked synthetic athlete previews. Preview is read-only and does not create an athlete login; never use a real client's history or contact information as disposable data.

## Required regression evidence before rollout

Test both coach and athlete entry points in Chromium and WebKit, at narrow phone and tablet sizes, not only the page where a bug was reported. Check the actual click, save, reload and downstream result. Cover coach assignment, template changes, personal overrides, scheduled program rollover, repeated workout days, session moves, historical logs, onboarding, notification consent, and Help against every affected route. Browser emulation does not prove physical iPhone/Android installation or push receipt. Record those as separate checks.
