import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { mailerStatus, sendMail } from "@/lib/mailer";
import { accessToken, tokenHash, accessLifetimeMs, accessCooldownMs, organizationSlug, accessLink, clientAccessOrigin } from "@/lib/client-access";

const schema = z.object({ email: z.string().trim().toLowerCase().email().max(254), purpose: z.enum(["SIGNUP", "RESET"]) });
const generic = () => NextResponse.json({ ok: true });

export async function POST(request: Request) {
  const result = schema.safeParse(await request.json().catch(() => null));
  if (!result.success) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  const origin = clientAccessOrigin();
  if (!origin || !mailerStatus().configured) return NextResponse.json({ error: "Email delivery is not configured. Contact your coach." }, { status: 503 });
  const { email, purpose } = result.data;
  const organization = await prisma.organization.findUnique({ where: { slug: organizationSlug }, select: { id: true } });
  if (!organization) return NextResponse.json({ error: "Athlete registration is not configured." }, { status: 503 });
  const user = await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { role: true, isActive: true, organizationId: true } });
  if (purpose === "SIGNUP" ? Boolean(user) : !user || user.role !== "CLIENT" || !user.isActive || user.organizationId !== organization.id) return generic();
  const now = new Date();
  const cutoff = new Date(now.getTime() - accessCooldownMs);
  // Bound outstanding email requests per address and across the instance.
  const recent = await prisma.clientAccessToken.count({ where: { requestedAt: { gte: cutoff } } });
  if (recent >= 30) return generic();
  const token = accessToken();
  const data = { tokenHash: tokenHash(token), requestedAt: now, expiresAt: new Date(now.getTime() + accessLifetimeMs) };
  const existing = await prisma.clientAccessToken.findUnique({ where: { email_purpose: { email, purpose } }, select: { id: true } });
  if (existing) {
    const claimed = await prisma.clientAccessToken.updateMany({ where: { id: existing.id, requestedAt: { lte: cutoff } }, data });
    if (!claimed.count) return generic();
  } else {
    const claimed = await prisma.clientAccessToken.createMany({ data: [{ email, purpose, ...data }], skipDuplicates: true });
    if (!claimed.count) return generic();
  }
  const link = accessLink(origin, purpose, token);
  const sent = await sendMail({ to: email, subject: purpose === "SIGNUP" ? "Set up your JMDeLoCoaching account" : "Reset your JMDeLoCoaching password", text: "Open this secure link to " + (purpose === "SIGNUP" ? "create your athlete account" : "reset your password") + ":\n\n" + link + "\n\nThis link expires in 30 minutes and can only be used once. If you did not request this, ignore this email." });
  if (!sent) {
    await prisma.clientAccessToken.deleteMany({ where: { tokenHash: data.tokenHash } });
    return NextResponse.json({ error: "Email could not be sent. Please try again or contact your coach." }, { status: 503 });
  }
  return generic();
}
