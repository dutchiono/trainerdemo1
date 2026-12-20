import { PublicStatusPage } from "@/components/PublicStatusPage";

export default function NotFound() {
  return (
    <PublicStatusPage title="We couldn’t find that page" secondary={{ href: "/", label: "Go to homepage" }}>
      <p>This link may have expired or the page may have moved. If your coach sent the link, ask for a new one.</p>
    </PublicStatusPage>
  );
}
