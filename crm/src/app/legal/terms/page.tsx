import { athleteTermsEffectiveDate } from "@/lib/athlete-terms";
import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";

export const metadata: Metadata = { title: "Terms of Service | DeLoCo Training" };

export default function TermsPage() {
  return (
    <LegalPage title="Terms of Service">
      <p className="text-sm font-semibold">Effective {athleteTermsEffectiveDate}</p>
      <section>
        <h2>Who does what</h2>
        <p>Jon at DeLoCo Training provides the coaching. Dutch Iono develops the software and provides limited technical support. Dutch is not your coach and does not provide training, nutrition or medical advice through this service.</p>
      </section>
      <section>
        <h2>Using the workspace</h2>
        <p>The workspace helps you and your coach manage workouts, appointments and check-ins. Keep your sign-in details private, use only accounts you’re authorized to access, and don’t upload information you don’t have permission to share. Don’t try to access someone else’s records or interfere with the service. Tell your coach if you suspect someone else is using your account.</p>
      </section>
      <section>
        <h2>Coaching and safety</h2>
        <p>Exercise carries risks. The workspace is not a medical or emergency service. Don’t use check-ins or app messages for urgent help. For an emergency, contact local emergency services.</p>
      </section>
      <section>
        <h2>Booking and paying for coaching</h2>
        <p>Creating an athlete account does not require payment. If you choose paid coaching, check the price, billing schedule, and cancellation or refund terms with DeLoCo Training before paying. Contact Jon about bookings, changes, and charges. Publishing these terms does not change a coaching agreement you already have.</p>
      </section>
      <section>
        <h2>Privacy and optional information</h2>
        <p>The Privacy Notice explains how information is used and how to change optional data choices. A conversation with your coach is not consent inside the app. These terms do not grant consent to optional data collection.</p>
      </section>
      <section>
        <h2>Availability and responsibility</h2>
        <p>The workspace may be unavailable at times, including during maintenance or outages. As far as the law allows, DeLoCo Training and the platform developer are not responsible under these terms for indirect losses arising from use of the workspace. This does not limit rights or remedies that the law does not let us exclude, or change your coaching agreement.</p>
      </section>
      <section>
        <h2>Questions and support</h2>
        <p>Contact Jon through the same channel you use to arrange coaching. For a technical issue, tell Jon what happened and ask him to route it to platform support. Dutch’s <a className="underline underline-offset-2" href="https://miono.live/">developer site</a> is also available for technical support inquiries, not coaching or medical questions. Don’t send your password or payment card number.</p>
      </section>
    </LegalPage>
  );
}
