import { PublicSignupForm } from "@/components/PublicSignupForm";
import { AthleteAccessForm } from "@/components/AthleteAccessForm";
import { requiresAthleteInvite } from "@/lib/athlete-pilot";

export const dynamic = "force-dynamic";
export default function Page() {
  return requiresAthleteInvite() ? <AthleteAccessForm mode="register" inviteRequired /> : <PublicSignupForm mode="request" />;
}
