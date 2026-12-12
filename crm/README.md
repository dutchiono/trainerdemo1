# Trainer CRM

Trainer Jon's coaching platform: client management, workout programming and tracking, interactive onboarding and weekly check-ins, scheduling, billing, Stripe checkout plumbing, and trainer/client workspaces.

Live demo: [delocotraining.miono.live](https://delocotraining.miono.live)

## Local setup

Requires Node.js 22+ and PostgreSQL.

```bash
cp .env.example .env
npm install
npx prisma generate
npx prisma db push
npm run db:seed
npm run dev
```

Open `http://localhost:3000`.

## Validation

```bash
npm run lint
npm run typecheck
npm run build
```

## Training data

The checked-in training snapshot models the trainer's current spreadsheet workflow. Import it with:

```bash
npm run db:import-training
```

Manual active workout revisions are preserved when the snapshot is re-imported.
