import { timingSafeEqual } from "node:crypto";
import { dispatchReminderPush } from "@/lib/reminder-push-dispatch";
import { pushError, pushJson, reminderConfig } from "@/lib/reminder-push-server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const config = reminderConfig();
  if (!config) return pushError(404, "unavailable");
  const got = request.headers.get("authorization");
  const expected = `Bearer ${config.runnerToken}`;
  if (!got || got.length !== expected.length || !/^[ -~]+$/.test(got) ||
      !timingSafeEqual(Buffer.from(got), Buffer.from(expected))) return pushError(404, "unavailable");
  try {
    return pushJson(await dispatchReminderPush(config));
  } catch {
    return pushError(503, "unavailable");
  }
}
