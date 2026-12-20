import { readFileSync } from "node:fs";
import { z } from "zod";
import { prisma } from "../src/lib/prisma";
import { accessToken, organizationSlug, clientAccessOrigin, pilotInviteLink } from "../src/lib/client-access";
import { pilotInviteHash, pilotInviteLifetimeMs, requiresAthleteInvite } from "../src/lib/athlete-pilot";

async function main() {
  if (!requiresAthleteInvite()) throw new Error("Invite-only signup mode is not enabled.");
  const origin = clientAccessOrigin();
  if (!origin) throw new Error("Configure the canonical Trainer URL before issuing an invitation.");
  // The operator supplies an approved email on stdin so it is not a command argument.
  const email = z.string().trim().toLowerCase().email().max(254).parse(readFileSync(0, "utf8"));
  const code = accessToken();
  const tokenHash = pilotInviteHash(code);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + pilotInviteLifetimeMs);
  await prisma.$transaction(async (tx) => {
    const organization = await tx.organization.findUnique({ where: { slug: organizationSlug }, select: { id: true } });
    if (!organization) throw new Error("Trainer organization not found.");
    const existing = await tx.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true } });
    const profile = await tx.client.findFirst({ where: { organizationId: organization.id, email: { equals: email, mode: "insensitive" } }, select: { id: true } });
    if (existing || profile) throw new Error("An account or profile already exists. Don’t issue a pilot invitation for that address.");
    await tx.clientAccessToken.upsert({
      where: { email_purpose: { email, purpose: "SIGNUP" } },
      create: { email, purpose: "SIGNUP", tokenHash, requestedAt: now, expiresAt },
      update: { tokenHash, requestedAt: now, expiresAt },
    });
  }, { isolationLevel: "Serializable" });
  // Show once on the operator's restricted terminal. The secret is in the browser fragment.
  process.stdout.write(pilotInviteLink(origin, code) + "\n");
}

main().catch((cause: unknown) => {
  const known = cause instanceof Error && [
    "Invite-only signup mode is not enabled.",
    "Trainer organization not found.",
    "Configure the canonical Trainer URL before issuing an invitation.",
    "An account or profile already exists. Don’t issue a pilot invitation for that address.",
  ].includes(cause.message);
  console.error(known && cause instanceof Error ? cause.message : "Could not issue an invitation. Verify environment and email, then try again.");
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
