import "dotenv/config";
import { hash } from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required");
const prisma = new PrismaClient({ adapter: new PrismaPg(databaseUrl) });

function localTimeInZone(dateKey: string, hour: number, timeZone: string) {
  const target = Date.parse(`${dateKey}T${String(hour).padStart(2, "0")}:00:00Z`);
  let result = target;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(result));
    const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((item) => item.type === type)?.value);
    const observed = Date.UTC(part("year"), part("month") - 1, part("day"), part("hour"), part("minute"));
    result += target - observed;
  }
  return new Date(result);
}

async function main() {
  const organization = await prisma.organization.upsert({
    where: { slug: "trainer-jon" },
    update: {},
    create: { name: "Trainer Jon", slug: "trainer-jon", email: "owner@jontrainer.miono.live" },
  });
  const owner = await prisma.user.upsert({
    where: { email: "demo@jontrainer.miono.live" },
    update: { organizationId: organization.id, role: "OWNER", isActive: true },
    create: { organizationId: organization.id, email: "demo@jontrainer.miono.live", passwordHash: await hash(process.env.DEMO_PASSWORD || "demo1234", 12), name: "Jon Carter", role: "OWNER" },
  });
  const maya = await prisma.user.upsert({
    where: { email: "maya@jontrainer.miono.live" },
    update: { organizationId: organization.id, role: "TRAINER", isActive: true },
    create: { organizationId: organization.id, email: "maya@jontrainer.miono.live", passwordHash: await hash(process.env.DEMO_PASSWORD || "demo1234", 12), name: "Maya Patel", role: "TRAINER" },
  });
  const existingClients = await prisma.client.count({ where: { organizationId: organization.id } });
  if (!existingClients) {
    const alex = await prisma.client.create({ data: { organizationId: organization.id, assignedTrainerId: owner.id, firstName: "Alex", lastName: "Morgan", email: "alex@example.test", status: "ACTIVE", goals: "Build strength", joinedAt: new Date() } });
    const jordan = await prisma.client.create({ data: { organizationId: organization.id, assignedTrainerId: maya.id, firstName: "Jordan", lastName: "Lee", email: "jordan@example.test", status: "ACTIVE", goals: "Improve conditioning", joinedAt: new Date() } });
    const nowParts = new Intl.DateTimeFormat("en-US", { timeZone: organization.timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
    const nowPart = (type: Intl.DateTimeFormatPartTypes) => Number(nowParts.find((item) => item.type === type)?.value);
    const monday = new Date(Date.UTC(nowPart("year"), nowPart("month") - 1, nowPart("day"))); monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
    const at = (day: number, hour: number) => { const date = new Date(monday); date.setUTCDate(date.getUTCDate() + day); return localTimeInZone(date.toISOString().slice(0, 10), hour, organization.timezone); };
    await prisma.calendarEvent.createMany({ data: [
      { organizationId: organization.id, clientId: alex.id, trainerId: owner.id, createdById: owner.id, title: "Strength session", type: "SESSION", startsAt: at(0, 8), endsAt: at(0, 9) },
      { organizationId: organization.id, clientId: jordan.id, trainerId: maya.id, createdById: owner.id, title: "Conditioning", type: "SESSION", startsAt: at(1, 11), endsAt: at(1, 12) },
      { organizationId: organization.id, clientId: alex.id, trainerId: owner.id, createdById: owner.id, title: "Weekly check-in", type: "CHECK_IN", startsAt: at(3, 16), endsAt: new Date(at(3, 16).getTime() + 30 * 60000) },
    ] });
    await prisma.invoice.create({ data: { organizationId: organization.id, clientId: alex.id, number: "INV-1001", status: "OPEN", subtotalCents: 14900, totalCents: 14900, dueAt: new Date(Date.now() + 7 * 86400000), lineItems: { create: [{ description: "Monthly coaching", quantity: 1, unitPriceCents: 14900, totalCents: 14900 }] } } });
  }
  const services = await prisma.service.count({ where: { organizationId: organization.id } });
  if (!services) await prisma.service.createMany({ data: [
    { organizationId: organization.id, name: "Monthly coaching", description: "Training plan, weekly check-ins, and coach feedback", priceCents: 14900, yearlyPriceCents: 149000, yearlyDiscountPercent: 17, billingInterval: "month", recurring: true, sortOrder: 0 },
    { organizationId: organization.id, name: "Personal training session", description: "One scheduled 1-on-1 training session", priceCents: 7500, billingInterval: "one_time", recurring: false, sortOrder: 1 },
    { organizationId: organization.id, name: "Nutrition review", description: "Nutrition plan review and tailored adjustments", priceCents: 5000, billingInterval: "one_time", recurring: false, sortOrder: 2 },
  ] });
}

main().finally(() => prisma.$disconnect());
