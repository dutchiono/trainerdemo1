import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const schema = z.object({
  status: z.enum(["UNREAD", "ACKNOWLEDGED", "RESOLVED"]).optional(),
  trainerNote: z.string().trim().max(1000).optional().nullable(),
});

export async function PATCH(request: Request, context: { params: Promise<{ alertId: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user || !["OWNER", "ADMIN", "TRAINER", "ASSISTANT"].includes(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const { alertId } = await context.params;
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Invalid update" }, { status: 400 });

  const existing = await prisma.coachAlert.findFirst({
    where: { id: alertId, organizationId: session.user.organizationId },
    select: { id: true },
  });
  if (!existing) return NextResponse.json({ error: "Alert not found" }, { status: 404 });

  const alert = await prisma.coachAlert.update({
    where: { id: alertId },
    data: {
      ...(parsed.data.status ? { status: parsed.data.status } : {}),
      ...(parsed.data.trainerNote !== undefined ? { trainerNote: parsed.data.trainerNote || null } : {}),
    },
  });
  return NextResponse.json({ alert });
}
