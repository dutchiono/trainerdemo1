import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { validConsentOrigin } from "@/lib/consent-origin";
import { prisma } from "@/lib/prisma";
import { endpointInput, smallJson } from "@/lib/reminder-push-policy";

export function reminderConfig() {
  if (process.env.TRAINER_REMINDER_PUSH_ENABLED !== "1") return null;
  const publicKey = process.env.TRAINER_PUSH_PUBLIC_KEY;
  const privateKey = process.env.TRAINER_PUSH_PRIVATE_KEY;
  const subject = process.env.TRAINER_PUSH_SUBJECT;
  const runnerToken = process.env.TRAINER_PUSH_RUNNER_TOKEN;
  if (!publicKey || !/^B[A-Za-z0-9_-]{86}$/.test(publicKey) ||
      !privateKey || !/^[A-Za-z0-9_-]{43}$/.test(privateKey) ||
      !subject || !/^mailto:[^@\s]+@[^@\s.]+\.[^@\s]+$/.test(subject) ||
      !runnerToken || !/^[A-Za-z0-9_-]{43,128}$/.test(runnerToken)) return null;
  return { publicKey, privateKey, subject, runnerToken };
}

export function pushJson(body: Readonly<Record<string, unknown>>, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export const pushError = (status: number, code: string) => pushJson({ code }, status);

export async function currentAthlete(requireActive = true) {
  const session = await getServerSession(authOptions).catch(() => null);
  if (session?.user?.role !== "CLIENT") return null;
  const client = await prisma.client.findFirst({
    where: { userId: session.user.id, organizationId: session.user.organizationId, ...(requireActive ? { status: "ACTIVE" } : {}) },
    select: { userId: true },
  });
  return client?.userId ?? null;
}

export function sameOrigin(request: Request) {
  return validConsentOrigin(request.headers.get("origin"), request.headers.get("sec-fetch-site"));
}

export async function readEndpoint(request: Request) {
  const value = endpointInput.safeParse(await smallJson(request));
  return value.success ? value.data.endpoint : null;
}
