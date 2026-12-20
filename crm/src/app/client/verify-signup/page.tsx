import type { Metadata } from "next";
import { PublicStatusPage } from "@/components/PublicStatusPage";
import { PublicSignupForm } from "@/components/PublicSignupForm";
import { requiresAthleteInvite } from "@/lib/athlete-pilot";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { referrer: "no-referrer", robots: { index: false, follow: false } };
export default function Page() {
  return requiresAthleteInvite() ? (
    <PublicStatusPage title="Public signup is not enabled." secondary={{ href: "/client/register", label: "Use an invitation" }}>
      <p>New athletes can use the invitation supplied by their coach.</p>
    </PublicStatusPage>
  ) : <PublicSignupForm mode="complete" />;
}
