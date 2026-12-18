import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/PageHeader";
import { authOptions } from "@/lib/auth";

const liveOrigin = "https://delocotraining.miono.live";
const stagingOrigin = "https://delocotraining-staging.miono.live";

const sections = [
  {
    label: "Workspace",
    pages: [
      ["Dashboard", "/dashboard"],
      ["Insights", "/insights"],
    ],
  },
  {
    label: "Coaching",
    pages: [
      ["Clients", "/clients"],
      ["Schedule", "/calendar"],
      ["Check-ins", "/check-ins"],
    ],
  },
  {
    label: "Programming",
    pages: [
      ["Client programs", "/client-editor"],
      ["Workout templates", "/programs"],
      ["Nutrition templates", "/nutrition"],
      ["Habit templates", "/habits"],
      ["Training library", "/training-library"],
    ],
  },
  {
    label: "Business",
    pages: [
      ["Billing", "/billing"],
      ["Team", "/team"],
    ],
  },
  {
    label: "System",
    pages: [
      ["Onboarding", "/onboarding"],
      ["Onboarding setup", "/onboarding/setup"],
      ["Spreadsheet sync", "/data-sync"],
      ["Launch checklist", "/launch-checklist"],
      ["Builder dashboard", "/builder"],
    ],
  },
  {
    label: "Public and athlete access",
    pages: [
      ["Public landing", "/"],
      ["Staff sign-in", "/login"],
      ["Athlete landing", "/client"],
      ["Athlete signup", "/client/register"],
      ["Athlete password recovery", "/client/forgot"],
    ],
  },
] as const;

export default async function AccessDirectoryPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  if (session.user.role === "CLIENT") redirect("/dashboard");

  return (
    <>
      <PageHeader
        eyebrow="SYSTEM"
        title="Access directory"
        description="Open every staff, testing, and athlete page in production or staging."
      />
      <div className="grid gap-5 xl:grid-cols-2">
        {sections.map((section) => (
          <section key={section.label} className="overflow-hidden rounded-2xl border border-[#D9D5CC] bg-white">
            <h2 className="border-b border-[#D9D5CC] bg-[#F6F6F2] px-5 py-3 text-sm font-black uppercase tracking-wider text-[#2A2926]">
              {section.label}
            </h2>
            <ul className="divide-y divide-[#E7E4DC]">
              {section.pages.map(([name, path]) => (
                <li key={path} className="grid grid-cols-[1fr_auto_auto] items-center gap-2 px-5 py-3">
                  <div className="min-w-0">
                    <strong className="block text-sm text-[#2A2926]">{name}</strong>
                    <code className="text-xs text-[#6B665E]">{path}</code>
                  </div>
                  <Link href={`${liveOrigin}${path}`} className="rounded-lg bg-[#185B47] px-3 py-2 text-xs font-bold text-white">
                    Live
                  </Link>
                  <Link href={`${stagingOrigin}${path}`} className="rounded-lg border border-[#185B47] px-3 py-2 text-xs font-bold text-[#185B47]">
                    Staging
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
