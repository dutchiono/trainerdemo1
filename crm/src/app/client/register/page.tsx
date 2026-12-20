import { TrainerLoginForm } from "@/components/TrainerLoginForm";
import { AthleteAccessForm } from "@/components/AthleteAccessForm";
import { requiresAthleteInvite } from "@/lib/athlete-pilot";

export const dynamic = "force-dynamic";
export default function Page() {
  return requiresAthleteInvite() ? <AthleteAccessForm mode="register" inviteRequired /> : <TrainerLoginForm demoEmail="" demoPassword="" inviteRequired={false} initialCreating />;
}
