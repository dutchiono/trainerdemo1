import { NextResponse } from "next/server";
import { hash } from "bcryptjs";
import { z } from "zod";
import { athleteTermsVersion } from "@/lib/athlete-terms";
import { prisma } from "@/lib/prisma";
import { pilotInviteAcceptedAction, pilotInviteCodePattern, pilotInviteHash, requiresAthleteInvite } from "@/lib/athlete-pilot";
import { organizationSlug, validPassword } from "@/lib/client-access";

const schema = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().max(72).refine(validPassword),
  inviteCode: z.string().trim().max(100).optional(),
  acceptedTermsVersion: z.string().optional(),
});
class RegistrationConflict extends Error {}
class PilotInviteRequired extends Error {}
const inviteError = () => NextResponse.json({ error: "Use a valid signup link with the email your coach invited, or ask your coach for a new link." }, { status: 403 });

export async function POST(request: Request) {
  if (!requiresAthleteInvite()) return NextResponse.json({ error: "Verify your own email from the signup page to create an account." }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter your name, valid email and a password of at least 12 characters (maximum 72 UTF-8 bytes)." }, { status: 400 });
  if (parsed.data.acceptedTermsVersion !== athleteTermsVersion) return NextResponse.json({ error: "Accept the current Terms of Service to create your account." }, { status: 400 });
  const { firstName, lastName, email, password, inviteCode } = parsed.data;
  let inviteDigest: string | undefined;
  if (requiresAthleteInvite()) {
    if (!inviteCode || !pilotInviteCodePattern.test(inviteCode)) return inviteError();
    inviteDigest = pilotInviteHash(inviteCode);
    const pending = await prisma.clientAccessToken.findUnique({
      where: { tokenHash: inviteDigest },
      select: { email: true, purpose: true, expiresAt: true },
    });
    if (!pending || pending.purpose !== "SIGNUP" || pending.email !== email || pending.expiresAt <= new Date()) return inviteError();
  }
  const organization = await prisma.organization.findUnique({ where: { slug: organizationSlug }, select: { id: true } });
  if (!organization) return NextResponse.json({ error: "Athlete registration is not configured." }, { status: 503 });
  const passwordHash = await hash(password, 12);
  try {
    await prisma.$transaction(async (tx) => {
      if (inviteDigest) {
        const claimed = await tx.clientAccessToken.deleteMany({
          where: { tokenHash: inviteDigest, email, purpose: "SIGNUP", expiresAt: { gt: new Date() } },
        });
        if (claimed.count !== 1) throw new PilotInviteRequired();
      }
      const existing = await tx.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true } });
      const profile = await tx.client.findFirst({ where: { organizationId: organization.id, email: { equals: email, mode: "insensitive" } }, select: { id: true } });
      if (existing || profile) throw new RegistrationConflict();
      const user = await tx.user.create({ data: { organizationId: organization.id, email, passwordHash, name: firstName + " " + lastName, role: "CLIENT", isActive: true } });
      const client = await tx.client.create({ data: { organizationId: organization.id, userId: user.id, firstName, lastName, email, status: "LEAD", joinedAt: new Date() } });
      if (inviteDigest) await tx.auditEvent.create({
        data: { organizationId: organization.id, actorId: user.id, action: pilotInviteAcceptedAction, entityType: "Client", entityId: client.id },
      });
      await tx.auditEvent.create({ data: { organizationId: organization.id, actorId: user.id, action: "athlete.terms.accepted", entityType: "User", entityId: user.id, metadata: { version: athleteTermsVersion } } });
      await tx.auditEvent.create({ data: { organizationId: organization.id, actorId: user.id, action: "athlete.registered", entityType: "User", entityId: user.id } });
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    if (error instanceof PilotInviteRequired) return inviteError();
    if (error instanceof RegistrationConflict || (typeof error === "object" && error !== null && "code" in error && ["P2002", "P2034"].includes(String(error.code)))) return NextResponse.json({ error: "Account could not be created. Sign in, reset your password, or contact your coach if you already have a profile." }, { status: 409 });
    console.error("[client-access] registration failed", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ error: "Could not create your account. Please try again." }, { status: 500 });
  }
  return NextResponse.json({ ok: true }, { status: 201 });
}
