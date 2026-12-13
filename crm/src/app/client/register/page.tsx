import { AthleteAccessForm } from "@/components/AthleteAccessForm";
import { requiresAthleteInvite } from "@/lib/athlete-pilot";

export const dynamic = "force-dynamic";
export default function Page() {
  return <AthleteAccessForm mode="register" inviteRequired={requiresAthleteInvite()} />;
}
