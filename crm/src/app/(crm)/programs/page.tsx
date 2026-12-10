import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { TrainerWorkoutPrograms } from "@/components/TrainerWorkoutPrograms";

export default async function ProgramsPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  if (session.user.role === "CLIENT") redirect("/dashboard");
  return <TrainerWorkoutPrograms organizationId={session.user.organizationId} />;
}
