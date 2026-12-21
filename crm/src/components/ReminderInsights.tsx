import Link from "next/link";
import { loadClientReminderStatus, loadReminderInsights, reminderLabels } from "@/lib/reminder-insights";

type Actor = { organizationId: string; role: string };
const sectionClass = "my-6 rounded-xl border border-field-line p-4 sm:p-6";

export async function ReminderInsights({ actor }: { actor: Actor }) {
  const report = await loadReminderInsights(actor).catch(() => null);
  return (
    <section aria-labelledby="reminder-insights-heading" className={sectionClass}>
      <h2 id="reminder-insights-heading" className="text-xl font-black">Reminder activity</h2>
      <p className="mt-1 text-sm text-field-muted">Last 30 days of recorded sends. <Link href="/access-directory#reminder-guide" className="font-bold underline">How reminders work</Link></p>
      {!report ? <p role="status" className="mt-3 text-sm">Reminder reporting is unavailable. Try again later.</p> : <>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[34rem] text-left text-sm">
            <thead><tr>{["Reminder type", "Sent", "Opened", "Completed afterward"].map((label) =>
              <th key={label} scope="col" className="px-2 py-2">{label}</th>,
            )}</tr></thead>
            <tbody>{report.rows.map(({ category, sent, opened, completed }) =>
              <tr key={category} className="border-t border-field-line">
                <th scope="row" className="px-2 py-2 font-bold">{reminderLabels[category as keyof typeof reminderLabels]}</th>
                <td className="px-2 py-2">{sent}</td><td className="px-2 py-2">{opened}</td>
                <td className="px-2 py-2">{category === "APPOINTMENT" ? "Not measured" : completed}</td>
              </tr>,
            )}</tbody>
          </table>
        </div>
        {report.limited && <p role="status" className="mt-3 text-sm">Showing the most recent 10,000 recorded sends in this period.</p>}
        <p className="mt-3 text-sm text-field-muted">Sent means accepted by the push service, not confirmed handset delivery. Opened means one signed-in tap per send. Completed afterward means at least one matching item was recorded within seven days after the send; it does not prove the reminder caused it. Counts are per device send. One send can cover several types, so type rows may overlap. Appointment completion is not measured.</p>
      </>}
    </section>
  );
}

const statusLabels: Record<string, string> = {
  ACCEPTED: "Accepted by push service",
  FAILED: "Provider request failed",
  EXPIRED: "Device subscription expired",
  SKIPPED: "Skipped",
  PENDING: "Claimed; no outcome recorded yet",
};

export async function ClientReminderStatus({ actor, clientId, includeDue = false }: { actor: Actor; clientId: string; includeDue?: boolean }) {
  const data = await loadClientReminderStatus(actor, clientId, new Date(), includeDue).catch(() => null);
  return (
    <section aria-labelledby="client-reminder-heading" className={sectionClass}>
      <h2 id="client-reminder-heading" className="text-xl font-black">Program reminders</h2>
      <p className="mt-1 text-sm text-field-muted">Read-only. Athletes turn reminders on or off for each device.</p>
      {data ? <>
        <ul className="mt-3 space-y-2 text-sm">
          <li><b>Devices opted in:</b> {data.deviceCount}.</li>
          <li><b>Athlete eligibility:</b> {!data.accountLinked ? "No linked athlete login." : !data.isActive ? "Athlete or login is inactive." : data.deviceCount === 0 ? "No device is opted in." : "Active athlete with an opted-in device."}</li>
          <li><b>Program:</b> {data.hasCurrentPlan ? "Active plan today. Only eligible unfinished items can trigger a reminder." : "No active plan for today. No plan-based workout or habit reminders are due."}</li>
          <li><b>Habit and check-in reminders:</b> {data.optionalEnabled ? "Optional coaching data is enabled." : "Off because optional coaching data is disabled."}</li>
          <li><b>Next coaching appointment:</b> {data.nextAppointment ? new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "long", timeZone: data.timezone }).format(data.nextAppointment) : "None scheduled."}</li>
          <li><b>Latest recorded attempt:</b> {data.latest ? (statusLabels[data.latest.status] ?? "Unknown outcome") : "None recorded."} {data.latest?.openedAt ? "Opened by the athlete." : ""}</li>
        </ul>
        {data.isActive && !includeDue && <Link href={`/clients/${clientId}?reminders=due#client-reminder-heading`} prefetch={false} className="mt-3 inline-block text-sm font-bold underline">Check what’s due today</Link>}
        {includeDue && data.isActive && (data.due
          ? <p className="mt-3 text-sm"><b>Due now:</b> {data.due.workouts} workouts, {data.due.habits} habits, {data.due.checkIns} weekly check-ins. {data.due.workouts + data.due.habits + data.due.checkIns === 0 ? "No unfinished program items match the reminder rules right now." : "Whether a push goes out still depends on device opt-in, the local send window, and whether today’s reminder already went out."}</p>
          : <p role="status" className="mt-3 text-sm">Couldn’t check due items. Refresh to try again.</p>)}
        <p className="mt-3 text-sm text-field-muted">This is setup and attempt status, not a delivery guarantee or a prediction of the next send.</p>
      </> : <p role="status" className="mt-3 text-sm">Reminder status is unavailable. Try again later.</p>}
    </section>
  );
}
