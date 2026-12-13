import { NextResponse } from "next/server";
import { hash } from "bcryptjs";
import { z } from "zod";
import { athleteTermsVersion } from "@/lib/athlete-terms";
import { requiresAthleteInvite } from "@/lib/athlete-pilot";
import { prisma } from "@/lib/prisma";
import { tokenHash, organizationSlug, validPassword } from "@/lib/client-access";

const schema = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/), purpose: z.enum(["SIGNUP", "RESET"]), password: z.string().max(72), firstName: z.string().trim().min(1).max(80).optional(), lastName: z.string().trim().min(1).max(80).optional(), acceptedTermsVersion: z.string().optional() });
class AccessError extends Error {}

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !validPassword(parsed.data.password)) return NextResponse.json({ error: "Use a valid link and a password of at least 12 characters (maximum 72 UTF-8 bytes)." }, { status: 400 });
  const data = parsed.data;
  if (data.purpose === "SIGNUP" && requiresAthleteInvite()) {
    return NextResponse.json({ error: "Use the athlete registration page with your invitation code, or contact your coach." }, { status: 403 });
  }
  if (data.purpose === "SIGNUP" && (!data.firstName || !data.lastName)) return NextResponse.json({ error: "Enter your first and last name." }, { status: 400 });
  if (data.purpose === "SIGNUP" && data.acceptedTermsVersion !== athleteTermsVersion) return NextResponse.json({ error: "Accept the current Terms of Service to create your account." }, { status: 400 });
  const digest = tokenHash(data.token);
  const pending = await prisma.clientAccessToken.findUnique({ where: { tokenHash: digest } });
  if (!pending || pending.purpose !== data.purpose || pending.expiresAt <= new Date()) return NextResponse.json({ error: "This link is invalid or expired. Request a new one." }, { status: 400 });
  const passwordHash = await hash(data.password, 12);
  try {
    await prisma.$transaction(async (tx) => {
      const consumed = await tx.clientAccessToken.deleteMany({ where: { id: pending.id, tokenHash: digest, purpose: data.purpose, expiresAt: { gt: new Date() } } });
      if (consumed.count !== 1) throw new AccessError("This link is invalid or expired. Request a new one.");
      const organization = await tx.organization.findUnique({ where: { slug: organizationSlug }, select: { id: true } });
      if (!organization) throw new AccessError("Athlete access is not configured.");
      const existing = await tx.user.findFirst({ where: { email: { equals: pending.email, mode: "insensitive" } } });
      if (data.purpose === "RESET") {
        if (!existing?.isActive || existing.role !== "CLIENT" || existing.organizationId !== organization.id) throw new AccessError("This account cannot be reset here.");
        await tx.user.update({ where: { id: existing.id }, data: { passwordHash, authVersion: { increment: 1 } } });
        return;
      }
      if (existing) throw new AccessError("This account already exists. Sign in or reset your password.");
      const profiles = await tx.client.findMany({ where: { organizationId: organization.id, email: { equals: pending.email, mode: "insensitive" } }, select: { id: true, userId: true, status: true }, take: 2 });
      if (profiles.length > 1 || profiles.some((profile) => profile.userId || profile.status === "INACTIVE")) throw new AccessError("Contact your coach to resolve your existing profile.");
      const firstName = data.firstName!;
      const lastName = data.lastName!;
      const user = await tx.user.create({ data: { organizationId: organization.id, email: pending.email, passwordHash, name: firstName + " " + lastName, role: "CLIENT", isActive: true } });
      if (profiles[0]) {
        const linked = await tx.client.updateMany({ where: { id: profiles[0].id, userId: null, status: { not: "INACTIVE" } }, data: { userId: user.id } });
        if (linked.count !== 1) throw new AccessError("Contact your coach to resolve your existing profile.");
      } else {
        await tx.client.create({ data: { organizationId: organization.id, userId: user.id, firstName, lastName, email: pending.email, status: "LEAD", joinedAt: new Date() } });
      }
      await tx.auditEvent.create({ data: { organizationId: organization.id, actorId: user.id, action: "athlete.terms.accepted", entityType: "User", entityId: user.id, metadata: { version: athleteTermsVersion } } });
      await tx.auditEvent.create({ data: { organizationId: organization.id, actorId: user.id, action: "athlete.registered", entityType: "User", entityId: user.id } });
    });
  } catch (error) {
    if (error instanceof AccessError) return NextResponse.json({ error: error.message }, { status: 409 });
    console.error("[client-access] completion failed", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ error: "Could not finish this request. Try again or contact your coach." }, { status: 409 });
  }
  return NextResponse.json({ ok: true });
}
