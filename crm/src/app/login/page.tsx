import { TrainerLoginForm } from "@/components/TrainerLoginForm";
import { requiresAthleteInvite } from "@/lib/athlete-pilot";
export const dynamic = "force-dynamic";
export default function LoginPage() {
  // Only intentionally configured demo environments may expose prefilled credentials.
  const enabled = process.env.DEMO_LOGIN_ENABLED === "true" || /^https:\/\/jontrainer-staging\.miono\.live(?:\/|$)/.test(process.env.APP_URL || process.env.NEXTAUTH_URL || "");
  return <TrainerLoginForm inviteRequired={requiresAthleteInvite()} demoEmail={enabled ? "demo@jontrainer.miono.live" : ""} demoPassword={enabled ? process.env.DEMO_PASSWORD || "demo1234" : ""} />;
}
