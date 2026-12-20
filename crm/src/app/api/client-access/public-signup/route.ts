import type { Prisma } from "@/generated/prisma/client";
import { after, NextResponse } from "next/server";
import { hash } from "bcryptjs";
import { z } from "zod";
import { athleteTermsVersion } from "@/lib/athlete-terms";
import { requiresAthleteInvite } from "@/lib/athlete-pilot";
import { accessLifetimeMs, accessToken, clientAccessOrigin, organizationSlug, validPassword } from "@/lib/client-access";
import { validConsentOrigin } from "@/lib/consent-origin";
import { mailerStatus, sendMail } from "@/lib/mailer";
import { prisma } from "@/lib/prisma";
import { publicSignupDigest, publicSignupKey, publicSignupLink, publicSignupPrefix, publicSignupVerifiedAction } from "@/lib/public-athlete-signup";

export const runtime = "nodejs";

const emailSchema = z.string().trim().toLowerCase().email().max(254);
const requestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("request"), email: emailSchema }).strict(),
  z.object({
    action: z.literal("complete"), token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
    firstName: z.string().trim().min(1).max(80), lastName: z.string().trim().min(1).max(80),
    password: z.string().max(72).refine(validPassword), acceptedTermsVersion: z.literal(athleteTermsVersion),
  }).strict(),
]);
const json = (data: object, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
const unavailable = () => json({ error: "Signup is temporarily unavailable. Existing athletes can still sign in." }, 503);
const invalid = () => json({ error: "This signup link can’t be used. Request a new link or sign in if you already have an account." }, 409);
const accepted = () => json({ ok: true }, 202);
class UnavailableLink extends Error {}

export async function POST(request: Request) {
  const origin = clientAccessOrigin();
  // Missing or unrecognized mode always leaves pilot registration closed.
  if (requiresAthleteInvite()) return json({ error: "Public signup is not enabled." }, 404);
  if (!origin || !(process.env.MAIL_FROM?.trim() || process.env.RESEND_FROM_EMAIL?.trim()) || !mailerStatus().configured) return unavailable();
  if (!validConsentOrigin(request.headers.get("origin"), request.headers.get("sec-fetch-site"), [origin]) ||
      request.headers.get("content-type")?.split(";")[0]?.trim() !== "application/json") {
    return json({ error: "Open the Trainer signup page to continue." }, 403);
  }
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "Check your email or signup details and try again." }, 400);
  const data = parsed.data;
  const organization = await prisma.organization.findUnique({ where: { slug: organizationSlug }, select: { id: true } });
  if (!organization) return unavailable();
  const organizationId = organization.id;
  const prefix = publicSignupPrefix(organizationId);
  const ineligible = async (db: Prisma.TransactionClient, email: string) => {
    const [existingUser, existingClient] = await Promise.all([
      db.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true } }),
      db.client.findFirst({ where: { organizationId, email: { equals: email, mode: "insensitive" } }, select: { id: true } }),
    ]);
    return Boolean(existingUser || existingClient);
  };

  if (data.action === "request") {
    const email = data.email;
    const scopedKey = publicSignupKey(organizationId, email);
    const now = new Date();
    const minute = new Date(now.getTime() - 60_000);
    const tenMinutes = new Date(now.getTime() - 600_000);
    const day = new Date(now.getTime() - 86_400_000);
    const quotaPrefix = `public-signup-quota:v1:${organizationId}:`;
    const recipientPrefix = quotaPrefix + publicSignupDigest(organizationId, email) + ":";
    const expiresQuotas = new Date(now.getTime() + 86_400_000);
    const expiresAt = new Date(now.getTime() + accessLifetimeMs);
    const token = accessToken();
    const tokenHash = publicSignupDigest(organizationId, token);
    const quota = { purpose: "SIGNUP" as const, email: { startsWith: quotaPrefix } };
    // Do not make the response timing depend on whether an address is
    // registered, throttled, or sent a message by the configured transport.
    after(async () => {
      try {
        const queued = await prisma.$transaction(async tx => {
          if (await ineligible(tx, email)) return false;
          // Serializable count/reservation; incorrect concurrent callers cannot
          // all pass the shared limit simultaneously. Preserve reservations when
          // transport fails and after completion until the cooldown passes.
          const [minuteCount, dayCount, recipientCount] = await Promise.all([
            tx.clientAccessToken.count({ where: { ...quota, requestedAt: { gte: minute } } }),
            tx.clientAccessToken.count({ where: { ...quota, requestedAt: { gte: day } } }),
            tx.clientAccessToken.count({ where: { ...quota, email: { startsWith: recipientPrefix }, requestedAt: { gte: day } } }),
          ]);
          if (minuteCount >= 6 || dayCount >= 100 || recipientCount >= 3) return false;
          const current = await tx.clientAccessToken.findUnique({ where: { email_purpose: { email: scopedKey, purpose: "SIGNUP" } } });
          if (current && current.requestedAt >= tenMinutes) return false;
          if (current) await tx.clientAccessToken.update({ where: { id: current.id }, data: { tokenHash, expiresAt, requestedAt: now } });
          else await tx.clientAccessToken.create({ data: { email: scopedKey, purpose: "SIGNUP", tokenHash, expiresAt, requestedAt: now } });
          const pruneBefore = new Date(now.getTime() - 2 * 86_400_000);
          await tx.clientAccessToken.deleteMany({ where: {
            purpose: "SIGNUP", expiresAt: { lt: pruneBefore },
            OR: [{ email: { startsWith: quotaPrefix } }, { email: { startsWith: prefix } }],
          } });
          const quotaNonce = accessToken();
          await tx.clientAccessToken.create({ data: {
            email: recipientPrefix + quotaNonce, purpose: "SIGNUP",
            tokenHash: publicSignupDigest(organizationId, "quota:" + quotaNonce), requestedAt: now, expiresAt: expiresQuotas,
          } });
          return true;
        }, { isolationLevel: "Serializable" });
        if (!queued) return;
        const sent = await sendMail({
          to: email,
          subject: "Verify your email for DeLoCo Training",
          text: "Open this link to verify your email and create your DeLoCo Training account:\n\n" +
            publicSignupLink(origin, token) +
            "\n\nThis link works once and expires in 30 minutes. Ignore it if you didn’t request it.",
        });
        if (!sent) console.error("[public-athlete-signup] email delivery failed");
      } catch (error) {
        if (!(error && typeof error === "object" && "code" in error && ["P2002", "P2034"].includes(String(error.code)))) {
          console.error("[public-athlete-signup] request failed");
        }
      }
    });
    // Do not reveal existence, throttling, or delivery to the submitter.
    return accepted();
  }

  const digest = publicSignupDigest(organizationId, data.token);
  try {
    const pending = await prisma.clientAccessToken.findUnique({ where: { tokenHash: digest }, select: { email: true, purpose: true, expiresAt: true } });
    if (!pending || pending.purpose !== "SIGNUP" || !pending.email.startsWith(prefix) || pending.expiresAt <= new Date()) return invalid();
    const verified = emailSchema.safeParse(pending.email.slice(prefix.length));
    if (!verified.success) return invalid();
    const email = verified.data;
    const passwordHash = await hash(data.password, 12);
    await prisma.$transaction(async tx => {
      const claimed = await tx.clientAccessToken.updateMany({
        where: { tokenHash: digest, email: publicSignupKey(organizationId, email), purpose: "SIGNUP", expiresAt: { gt: new Date() } },
        data: { expiresAt: new Date(0) },
      });
      if (claimed.count !== 1 || await ineligible(tx, email)) throw new UnavailableLink();
      const user = await tx.user.create({
        data: { organizationId, email, passwordHash, name: data.firstName + " " + data.lastName, role: "CLIENT", isActive: true },
      });
      const client = await tx.client.create({
        data: { organizationId, userId: user.id, firstName: data.firstName, lastName: data.lastName, email, status: "LEAD", joinedAt: new Date() },
      });
      await tx.auditEvent.createMany({ data: [
        { organizationId, actorId: user.id, action: publicSignupVerifiedAction, entityType: "Client", entityId: client.id },
        { organizationId, actorId: user.id, action: "athlete.terms.accepted", entityType: "User", entityId: user.id, metadata: { version: athleteTermsVersion } },
        { organizationId, actorId: user.id, action: "athlete.registered", entityType: "User", entityId: user.id },
      ] });
    }, { isolationLevel: "Serializable" });
    return json({ ok: true, email }, 201);
  } catch (error) {
    if (!(error instanceof UnavailableLink) && !(error && typeof error === "object" && "code" in error && ["P2002", "P2034"].includes(String(error.code)))) {
      console.error("[public-athlete-signup] completion failed");
    }
    return invalid();
  }
}
