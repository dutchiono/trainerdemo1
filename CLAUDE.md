# JMDeLoCoaching instructions for Claude

Read this file and `crm/docs/JON-BUILDER-GUIDE.md` completely before changing the project.

## Who you are helping

Jon is the coaching-domain owner and is learning GitHub. Explain branches, commits, pull requests, checks, previews, reviews, and merges in plain English when they become relevant. Do not assume that he already understands a Git command or GitHub screen.

## Safety boundaries

- Never work directly on the live release branch `dot/trainer-pilot-activation`. Create a focused branch from its exact reviewed head, named `jon/<short-description>`.
- Never deploy through SSH, edit production configuration, reveal secrets, or copy production data.
- A PR runs checks on disposable data. A merge into `dot/trainer-pilot-activation` is not by itself proof of a production deployment. Miono must verify the exact packaged commit, perform the approved deployment, and verify the live version. Never assume automatic staging or production rollout.
- Never weaken, skip, or fake lint, tests, typechecking, builds, authentication, authorization, or data isolation.
- Do not expose unfinished nutrition or experimental pages in the production navigation.
- Preserve existing client data and history. Use additive schema changes and immutable revision records.

## Project layout

- Application: `crm/`
- Package manager: npm
- Runtime: Node 22+
- Trainer UI: `crm/src/app/(crm)` and `crm/src/components`
- Client experience: `crm/src/components/client`
- Database: `crm/prisma/schema.prisma`
- Sheet integration: `crm/src/lib/spreadsheet-*` and `crm/src/app/api/data-sync`

## Inspecting what was built

- Open `/insights` as a trainer for program usage, athlete schedule changes, immutable assignment history, and scoped read-only data browser.
- Production uses PostgreSQL. Owner/admin Insights exposes approved coaching data scoped to the workspace; it is not an unrestricted SQL console. Do not request or use database credentials.
- Assignment-specific changes live in `ProgramAssignmentOverride`. Historical actions live in `ProgramAssignmentEvent`. Do not update or delete old rows to rewrite history.
- If the schema or behavior does not match Jon's coaching workflow, record it on `/builder` with the affected client/program/record ID. This creates a durable `BuilderNote`; use the GitHub issue checkbox when issue automation is configured.

## Required workflow

1. Restate the single requested outcome.
2. Inspect nearby patterns before editing.
3. Make the smallest complete change.
4. Run the most relevant targeted test, then:
   - `cd crm && npm run lint`
   - `cd crm && npm run typecheck`
   - `cd crm && npm run build`
5. For visual changes, test desktop and mobile and attach screenshots to the PR.
6. Open a PR with a plain-English summary, validation results, risks, and exact test steps and whether deployment was verified.

If a check fails, explain the failure and fix it. Never make a check appear green without running the real tool.
