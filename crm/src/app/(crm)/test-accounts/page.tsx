import { getServerSession } from "next-auth";
import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/PageHeader";
import { CoachPushSelfTest } from "@/components/CoachPushSelfTest";
import { TestAccountsPanel } from "@/components/TestAccountsPanel";
import { authOptions } from "@/lib/auth";
import { mayManageTestAthletes } from "@/lib/test-athlete-access";

export const dynamic = "force-dynamic";

export default async function TestAccountsPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  if (!(await mayManageTestAthletes(session.user))) notFound();

  return (
    <>
      <PageHeader eyebrow="System" title="Test accounts" description="Try Trainer as an athlete without using a client’s account." />
      <TestAccountsPanel />
      <CoachPushSelfTest />
    </>
  );
}
