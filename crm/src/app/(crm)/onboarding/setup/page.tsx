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

  const organizationId = session.user.organizationId;
  const [template, services, programs] = await Promise.all([
    prisma.onboardingTemplate.findUnique({ where: { organizationId } }),
    prisma.service.findMany({
      where: { organizationId, active: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        priceCents: true,
        yearlyPriceCents: true,
        yearlyDiscountPercent: true,
        recurring: true,
      },
    }),
    prisma.program.findMany({
      where: { organizationId, status: { in: ["ACTIVE", "DRAFT"] } },
      orderBy: [{ status: "asc" }, { name: "asc" }],
      select: { id: true, name: true, status: true },
    }),
  ]);

  return (
    <>
      <PageHeader
        eyebrow="ONBOARDING SYSTEM"
        title="Onboarding setup"
        description="Shared expectations, weekly prompts, and dynamic per-program billing options used for every athlete."
      />
      <OnboardingTemplateEditor
        initial={template ? normalizeOnboardingTemplate(template.content) : defaultOnboardingTemplate}
        services={services}
        programs={programs}
      />
    </>
  );
}
