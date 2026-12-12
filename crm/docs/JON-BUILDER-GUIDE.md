# Jon's Builder Guide

This guide is for improving JMDeLoCoaching with Claude without changing the live client app before the work is reviewed.

## The four GitHub words you need

- **Branch:** a safe copy where you and Claude make one focused change.
- **Commit:** a named checkpoint containing the files changed so far.
- **Pull request (PR):** the page where you ask Miono to review that branch.
- **Merge:** accepting the reviewed PR into `main`. This is what authorizes production deployment.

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

The PR publishes to [delocotraining-staging.miono.live](https://delocotraining-staging.miono.live). This is a test app with a separate database. Real clients do not use it.

Check both desktop and phone. Test the exact workflow you changed. Leave a note on the PR if anything is wrong; Claude can update the same branch and the staging site will refresh.

## Production

Do not SSH to production. Do not paste production credentials into Claude. Do not ask Claude to bypass a failed check.

Miono reviews the PR. When the PR is approved and merged into `main`, GitHub deploys that exact reviewed commit to [delocotraining.miono.live](https://delocotraining.miono.live).

## Checking the data with Claude

Open [Insights](https://delocotraining.miono.live/insights) while signed in. Claude can help write a PostgreSQL `SELECT` query for the read-only console. It cannot change production data.

If the result shows that the app does not match the coaching workflow, open [Builder dashboard](https://delocotraining.miono.live/builder), add the client/program/record ID, describe expected versus actual behavior, and save the note. The note remains in the CRM for Miono even when no GitHub issue is opened.
