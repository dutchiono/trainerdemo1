import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { launchChecklist, launchChecklistKeys } from "@/lib/launch-checklist";
import { prisma } from "@/lib/prisma";

const schema = z.object({ key: z.string().min(1), checked: z.boolean(), notes: z.string().trim().max(2000), owner: z.enum(["Jon", "Together", "Miono"]) });

export async function PATCH(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user || session.user.role === "CLIENT") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success || !launchChecklistKeys.has(parsed.data.key)) return NextResponse.json({ error: "Invalid checklist item" }, { status: 400 });
  const definition = launchChecklist.find((item) => item.key === parsed.data.key);
  const item = await prisma.launchChecklistItem.upsert({
    where: { organizationId_key: { organizationId: session.user.organizationId, key: parsed.data.key } },
    create: { organizationId: session.user.organizationId, key: parsed.data.key, checked: parsed.data.checked, notes: parsed.data.notes || null, owner: parsed.data.owner || definition?.owner || "Together", completedAt: parsed.data.checked ? new Date() : null, updatedById: session.user.id },
    update: { checked: parsed.data.checked, notes: parsed.data.notes || null, owner: parsed.data.owner, completedAt: parsed.data.checked ? new Date() : null, updatedById: session.user.id },
  });
  return NextResponse.json({ id: item.id, checked: item.checked, updatedAt: item.updatedAt.toISOString() });
}
