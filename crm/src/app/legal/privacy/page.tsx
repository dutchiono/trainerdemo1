import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";

export const metadata: Metadata = { title: "Privacy Notice | DeLoCo Training" };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Notice">
      <p className="text-sm font-semibold">Effective December 12, 2026</p>
      <section>
        <h2>Who uses your information</h2>
        <p>Jon and authorized DeLoCo Training staff use the workspace to provide coaching and administer accounts. Dutch Iono develops and supports the platform. Dutch is not your coach; technical support can involve access to information needed to investigate or resolve a problem.</p>
      </section>
      <section>
        <h2>What the workspace handles and why</h2>
        <ul>
          <li><strong>Accounts:</strong> name, email, phone if provided, role, and a password hash are used to set up and protect accounts. Account email may be used for sign-in and password recovery.</li>
          <li><strong>Coaching:</strong> the app stores appointments, assigned programs, workout results, nutrition targets and logs, habits, and check-ins so your coach can review your progress and respond. Some records can contain sensitive information such as weight, sleep, pain, injuries and written reflections. Information can come from you or from your coaching organization.</li>
          <li><strong>Operations:</strong> the workspace records certain account or administrative actions to help operate and troubleshoot the service.</li>
          <li><strong>Phone reminders, if you enable them:</strong> the workspace uses your device’s push subscription and time zone to send reminders. Authorized coaching staff can see whether the push service accepted a reminder, whether you tapped it, and whether the related coaching work was recorded afterward. A tap is not proof that every notification reached your device.</li>
          <li><strong>Billing, if you use it:</strong> the workspace can store invoice and payment status and payment-provider references. Card details entered in a Stripe payment form go to Stripe.</li>
        </ul>
      </section>
      <section>
        <h2>Optional information and your choices</h2>
        <p>Optional coaching data is off until you turn it on in You → Privacy. When it is off, the workspace does not save new wellness check-ins, daily nutrition or habit logs, or the optional pain, effort and notes covered by this setting. Talking to Jon, signing in, or accepting the Terms does not turn it on. You can turn it off any time. This stops new optional entries covered by the setting; it does not delete information already saved. Ask Jon to correct or remove past information. You can still sign in, schedule, view your assigned workouts, and record your sets, reps, and load.</p>
      </section>
      <section>
        <h2>Services and browser storage</h2>
        <p>Hosting and account-email providers help run the workspace. If used, billing, spreadsheet and backup services may handle the information those features need. Opening an exercise video from another site can connect your browser to that video provider, which has its own privacy practices.</p>
        <p>Reminders use the push service for your browser or device. The notification itself does not show specific coaching details. You can turn reminders off for each device under Profile → Notifications. Turning them off stops future pushes to that device; it does not remove coaching records. Reminder activity in the workspace is normally kept for up to 90 days.</p>
        <p>Sign-in cookies keep you signed in. The browser can also save preferences and unfinished onboarding answers on your device. If you use a shared device, sign out and clear the site’s browser data when you’re done. Clearing browser data does not delete information saved to your account.</p>
      </section>
      <section>
        <h2>Privacy requests and retention</h2>
        <p>Contact Jon through the channel you use to arrange coaching to ask what information is held, get a copy, correct an error, request deletion, or ask how long information is kept. We may need to verify your identity before releasing or changing records. Coaching, security, payment and backup records serve different purposes. Some records may need to be kept for matters such as billing, account security, or legal obligations.</p>
        <p>If you need technical help with a privacy request, ask Jon to route it to platform support. Don’t send your password, full card number, or sensitive coaching details in a support message.</p>
      </section>
    </LegalPage>
  );
}
