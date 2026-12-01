import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/PageHeader";
import { OnboardingTemplateEditor } from "@/components/OnboardingTemplateEditor";
import { defaultOnboardingTemplate, normalizeOnboardingTemplate } from "@/data/onboarding-template";

export default async function OnboardingSetupPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  if (session.user.role === "CLIENT") redirect("/onboarding");
  const template = await prisma.onboardingTemplate.findUnique({ where: { organizationId: session.user.organizationId } });
  return <><PageHeader eyebrow="ONBOARDING SYSTEM" title="Onboarding setup" description="Shared expectations and weekly prompts used for every athlete." /><OnboardingTemplateEditor initial={template ? normalizeOnboardingTemplate(template.content) : defaultOnboardingTemplate} /></>;
}
