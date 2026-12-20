import { NextResponse } from "next/server";
import { hash } from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { tokenHash, organizationSlug, validPassword } from "@/lib/client-access";

const schema = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/), purpose: z.enum(["SIGNUP", "RESET"]), password: z.string().max(72), firstName: z.string().trim().min(1).max(80).optional(), lastName: z.string().trim().min(1).max(80).optional(), acceptedTermsVersion: z.string().optional() });
class AccessError extends Error {}

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !validPassword(parsed.data.password)) return NextResponse.json({ error: "Use a valid link and a password of at least 12 characters (maximum 72 UTF-8 bytes)." }, { status: 400 });
  const data = parsed.data;
  // Compatibility endpoint is reset-only, even when public signup is enabled.
  // Legacy SIGNUP tokens must never attach an account to a CRM record.
  if (data.purpose === "SIGNUP") return NextResponse.json({ error: "Start secure signup from the registration page." }, { status: 403 });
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
      if (!existing?.isActive || existing.role !== "CLIENT" || existing.organizationId !== organization.id) throw new AccessError("This account cannot be reset here.");
      await tx.user.update({ where: { id: existing.id }, data: { passwordHash, authVersion: { increment: 1 } } });
    });
  } catch (error) {
    if (error instanceof AccessError) return NextResponse.json({ error: error.message }, { status: 409 });
    console.error("[client-access] completion failed", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ error: "Could not finish this request. Try again or contact your coach." }, { status: 409 });
  }
  return NextResponse.json({ ok: true });
}
