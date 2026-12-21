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
        description="Find the Trainer guide and links to staff and athlete pages in production and staging."
      />
      <section id="reminder-guide" aria-labelledby="trainer-guide-title" className="mb-6 scroll-mt-16 rounded-2xl border border-field-line p-4 sm:p-6">
        <h2 id="trainer-guide-title" className="text-xl font-black">Trainer quick guide</h2>
        <p className="mt-1 text-sm text-field-muted">How programs, athlete controls, and reminder reporting fit together.</p>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div>
            <h3 className="font-bold">Build and assign a program</h3>
            <p className="mt-1 text-sm">Use <Link href="/programs" className="underline">Workout templates</Link>, <Link href="/habits" className="underline">Habit templates</Link>, or <Link href="/nutrition" className="underline">Nutrition templates</Link> to build the reusable plan. In <Link href="/client-editor" className="underline">Client programs</Link>, choose the athlete, the start date, and the templates. Client-specific changes belong on the assigned plan, not the reusable template.</p>
            <p className="mt-2 text-sm">Athletes find assigned habits under Coaching → Habits and Today → View today’s plan, not directly on Profile. Pending onboarding doesn’t hide assigned habits. Optional coaching data controls whether the athlete can log them.</p>
          </div>
          <div>
            <h3 className="font-bold">Turn on phone reminders</h3>
            <p className="mt-1 text-sm">The athlete goes to Profile → Notifications and opts in for that device. On iPhone or iPad, they must first add DeLoCo to the Home Screen and open it from there. Android requires a supported browser and notification permission. A coach preview cannot enroll a client’s device.</p>
            <p className="mt-2 text-sm">There’s no separate reminder calendar. Due workouts, habits, and weekly check-ins follow the assigned plan and consent. Coaching appointments follow <Link href="/calendar" className="underline">Schedule</Link>; moving or canceling an appointment changes future reminders. Newly assigned habits can be due when their schedule starts, not just because a template changed.</p>
          </div>
          {["OWNER","ADMIN"].includes(session.user.role) && <>
            <div>
              <h3 className="font-bold">See what happened in Insights</h3>
              <p className="mt-1 text-sm">Open <Link href="/insights" className="underline">Insights</Link> for workspace-level reminder counts and the coaching Data browser. Sent means the push service accepted the request, not that the phone displayed it. Opened means the athlete tapped the notification. Completed afterward means the related work was recorded later, not that the reminder caused the completion.</p>
              <p className="mt-2 text-sm">For one athlete, open their record under <Link href="/clients" className="underline">Clients</Link>. Review device enrollment and reminder status without opening their phone settings or changing their permission.</p>
            </div>
            <div>
              <h3 className="font-bold">Test your own phone</h3>
              <p className="mt-1 text-sm">Use <Link href="/test-accounts" className="underline">Test accounts</Link> to send a test to this device only. Keep the app installed and permission on. Confirm you actually see the test on the phone; acceptance on the admin screen alone is not a delivery check. Tests don’t count as client reminders.</p>
            </div>
          </>}
        </div>
      </section>
      <div className="grid gap-5 xl:grid-cols-2">
        {sections.map((section) => (
          <section key={section.label} className="overflow-hidden rounded-2xl border border-field-line bg-white">
            <h2 className="border-b border-field-line bg-field-mist px-5 py-3 text-sm font-black uppercase tracking-wider text-field-forest">
              {section.label}
            </h2>
            <ul className="divide-y divide-[#E7E4DC]">
              {section.pages.map(([name, path]) => (
                <li key={path} className="grid grid-cols-[1fr_auto_auto] items-center gap-2 px-5 py-3">
                  <div className="min-w-0">
                    <strong className="block text-sm text-field-forest">{name}</strong>
                    <code className="text-xs text-field-muted">{path}</code>
                  </div>
                  <Link href={`${liveOrigin}${path}`} className="rounded-lg bg-field-forest px-3 py-2 text-xs font-bold text-white">
                    Live
                  </Link>
                  <Link href={`${stagingOrigin}${path}`} className="rounded-lg border border-field-forest px-3 py-2 text-xs font-bold text-field-forest">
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
