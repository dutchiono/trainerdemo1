import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ clientId: string }> },
) {
  const session = await getServerSession(authOptions);
  if (!session?.user || session.user.role === "CLIENT")
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { clientId } = await context.params;
  const client = await prisma.client.findFirst({
    where: { id: clientId, organizationId: session.user.organizationId },
    select: {
      id: true,
      userId: true,
      firstName: true,
      lastName: true,
      email: true,
      _count: { select: { invoices: true, subscriptions: true } },
    },
  });
  if (!client)
    return NextResponse.json({ error: "Client not found" }, { status: 404 });
  if (client._count.invoices || client._count.subscriptions)
    return NextResponse.json(
      { error: "This client has billing history and cannot be deleted" },
      { status: 409 },
    );

  await prisma.$transaction(async (tx) => {
    if (client.userId) {
      await tx.user.update({
        where: { id: client.userId },
        data: { isActive: false },
      });
    }
    await tx.client.delete({ where: { id: client.id } });
    await tx.auditEvent.create({
      data: {
        organizationId: session.user.organizationId,
        actorId: session.user.id,
        action: "client.deleted",
        entityType: "Client",
        entityId: client.id,
        metadata: {
          name: `${client.firstName} ${client.lastName}`,
          email: client.email,
          loginDisabled: Boolean(client.userId),
        },
      },
    });
  });

  return NextResponse.json({ ok: true });
}
