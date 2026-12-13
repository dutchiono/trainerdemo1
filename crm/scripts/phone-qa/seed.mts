import assert from "node:assert/strict";
import { networkInterfaces } from "node:os";
import { hash } from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client";

const dsn = "postgresql://trainer_phone:synthetic-only@127.0.0.1:5432/trainer_phone";
assert.equal(process.env.DATABASE_URL, dsn);
assert.equal(process.env.TRAINER_SIGNUP_MODE, "invite-only");
assert.equal(Object.values(networkInterfaces()).flat().some((nic) => nic && !nic.internal), false);
for (const key of ["RESEND_API_KEY", "SMTP_HOST", "STRIPE_SECRET_KEY", "GOOGLE_SERVICE_ACCOUNT_JSON",
  "GOOGLE_SERVICE_ACCOUNT_JSON_BASE64", "GOOGLE_WORKBOOK_MAIN_ID"]) assert(!process.env[key]);
assert(process.env.SYNTHETIC_PASSWORD && /^[0-9a-f]{40}$/.test(process.env.SYNTHETIC_PASSWORD));
const db = new PrismaClient({ adapter: new PrismaPg(dsn) });
try {
  const target = await db.$queryRaw<{ db: string; identity: string }[]>`
    SELECT current_database() AS db, current_user AS identity
  `;
  assert.deepEqual(target, [{ db: "trainer_phone", identity: "trainer_phone" }]);
  assert.equal(await db.organization.count(), 0, "Only a new disposable database is allowed");
  const org = await db.organization.create({ data: { slug: "trainer-jon", name: "Synthetic Phone QA", timezone: "America/New_York" } });
  const passwordHash = await hash(process.env.SYNTHETIC_PASSWORD, 10);
  const owner = await db.user.create({ data: { email: "coach-phone@example.test", name: "Synthetic Coach",
    organizationId: org.id, role: "OWNER", passwordHash } });
  const user = await db.user.create({ data: { email: "athlete-phone@example.test", name: "Synthetic Athlete",
    organizationId: org.id, role: "CLIENT", passwordHash } });
  await db.client.create({ data: { organizationId: org.id, userId: user.id, assignedTrainerId: owner.id,
    firstName: "Synthetic", lastName: "Athlete", status: "ACTIVE", joinedAt: new Date() } });
} finally {
  await db.$disconnect();
}
