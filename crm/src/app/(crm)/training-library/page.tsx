import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/PageHeader";
import { TrainingLibraryEditor } from "@/components/TrainingLibraryEditor";

export default async function TrainingLibraryPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  if (session.user.role === "CLIENT") redirect("/workouts");
  const [references, exercises] = await Promise.all([
    prisma.trainingReference.findMany({ where: { organizationId: session.user.organizationId }, orderBy: [{ type: "asc" }, { sortOrder: "asc" }] }),
    prisma.exerciseLibraryEntry.findMany({ where: { organizationId: session.user.organizationId, active: true }, orderBy: [{ focus: "asc" }, { role: "asc" }, { sortOrder: "asc" }, { name: "asc" }] }),
  ]);
  return <><PageHeader eyebrow="TRAINING SYSTEM" title="Training library" description="Shared session flags, intensity definitions, and exercise choices for every program." /><TrainingLibraryEditor initialReferences={references.map((entry) => ({ type: entry.type, name: entry.name, intent: entry.intent, purpose: entry.purpose || "" }))} initialExercises={exercises.map((entry) => ({ name: entry.name, focus: entry.focus, role: entry.role, subcategory: entry.subcategory || "", videoUrl: entry.videoUrl || "" }))} /></>;
}
