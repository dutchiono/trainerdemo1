# Playwright browser-flow testing

`scripts/synthetic-pilot-walkthrough.mts` is the canonical end-to-end test for the trainer and
athlete journeys. It uses real Chromium or WebKit, the production Next.js build, and a disposable
PostgreSQL database. It does not mock application routes or mark steps green without assertions.

## Safety contract

- Use exactly `postgresql://qa:qa@127.0.0.1:55461/trainer_walk`. The walkthrough refuses any other
  database URL and requires the database to start empty.
- Never run this against staging, production, or a shared developer database.
- Leave Stripe, SMTP, Resend, and Google credentials unset. The walkthrough refuses to start when
  an external integration is configured.
- Use only the generated `example.test` accounts and synthetic records. Do not send invitations,
  email, calendar events, or payments to real services.
- Do not add skipped tests, `--passWithNoTests`, `|| true`, or replacement scripts that return
  success without running the browser and assertions.

## What the walkthrough proves

The test covers staff and athlete login boundaries, the staff access directory, PWA entry and
icons, invitation creation and consumption, pilot activation, the simulated Stripe-success
checkbox and its invoice/payment/audit writes, mobile role navigation, calendar isolation,
program assignment and workout completion, optional-data privacy, owner recovery, and athlete
password reset. Chromium exercises the full desktop workflow; WebKit exercises the shared core
plus the iPhone-profile workflow.

## Run it locally

Requirements: Node 22+, Docker, and a clean checkout. From `crm/`:

```bash
npm ci
npm install --no-save --package-lock=false playwright@1.56.1
npx playwright install --with-deps chromium webkit

docker run --rm --detach --name trainer-playwright-db \
  --env POSTGRES_DB=trainer_walk \
  --env POSTGRES_USER=qa \
  --env POSTGRES_PASSWORD=qa \
  --publish 127.0.0.1:55461:5432 postgres:17
```

Set the test-only environment in the same shell:

```bash
export DATABASE_URL=postgresql://qa:qa@127.0.0.1:55461/trainer_walk
export NEXTAUTH_URL=http://127.0.0.1:3121
export NEXTAUTH_SECRET=local-test-only-not-a-production-auth-secret
export TRAINER_SIGNUP_MODE=invite-only
export NEXT_TELEMETRY_DISABLED=1
```

Create the disposable schema and production build:

```bash
test "$DATABASE_URL" = postgresql://qa:qa@127.0.0.1:55461/trainer_walk
npx prisma generate
npx prisma db push --config prisma7.config.ts
npm run build
node ./node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3121
```

In a second shell with the same environment, run both engines. Recreate the empty database between
runs because each engine deliberately requires a fresh schema:

```bash
TRAINER_TEST_BROWSER=chromium node --import tsx scripts/synthetic-pilot-walkthrough.mts

docker rm --force trainer-playwright-db
docker run --rm --detach --name trainer-playwright-db \
  --env POSTGRES_DB=trainer_walk --env POSTGRES_USER=qa --env POSTGRES_PASSWORD=qa \
  --publish 127.0.0.1:55461:5432 postgres:17
npx prisma db push --config prisma7.config.ts
TRAINER_TEST_BROWSER=webkit node --import tsx scripts/synthetic-pilot-walkthrough.mts
```

Stop the Next.js process and disposable database when finished:

```bash
docker rm --force trainer-playwright-db
```

The PR workflow in `.github/workflows/trainer-pilot-checks.yml` is the authoritative clean-run
recipe. Its `athlete-browser-walkthrough` matrix runs the same script separately in Chromium and
WebKit on fresh GitHub runners.

## Extending a flow

1. Drive the real user-visible control by accessible role and label. Avoid CSS selectors when a
   stable label exists.
2. Wait for the relevant network response or navigation; do not use fixed sleeps.
3. Assert the visible result and the persisted database/audit result for mutations.
4. Assert the negative boundary too: wrong role, wrong tenant, replay, or unsafe origin as relevant.
5. Keep all fixtures synthetic and inside the disposable database.
6. Run `npm run lint`, `npm run typecheck`, `npm run build`, and both browser engines.

A UI-flow change is not complete because a screenshot looks correct. It is complete when the
browser action, authorization boundary, response, and durable state all agree in both CI browser
jobs. For debugging, keep the Next.js server log and rerun with `DEBUG=pw:api`; do not weaken an
assertion to make a failure disappear.
