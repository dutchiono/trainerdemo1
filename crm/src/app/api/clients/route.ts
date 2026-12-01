import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const createClientSchema = z.object({ firstName: z.string().trim().min(1).max(80), lastName: z.string().trim().min(1).max(80), email: z.union([z.string().trim().toLowerCase().email(), z.literal("")]).optional(), phone: z.string().trim().max(40).optional() });

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const where = session.user.role === "CLIENT" ? { organizationId: session.user.organizationId, userId: session.user.id } : { organizationId: session.user.organizationId };
  return NextResponse.json(await prisma.client.findMany({ where, orderBy: { lastName: "asc" } }));
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.user.role === "CLIENT") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = createClientSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Check the client details and try again" }, { status: 400 });
  const client = await prisma.client.create({ data: { organizationId: session.user.organizationId, firstName: parsed.data.firstName, lastName: parsed.data.lastName, email: parsed.data.email || null, phone: parsed.data.phone || null, status: "ACTIVE", joinedAt: new Date() } });
  await prisma.auditEvent.create({ data: { organizationId: session.user.organizationId, actorId: session.user.id, action: "client.created", entityType: "Client", entityId: client.id } });
  return NextResponse.json(client, { status: 201 });
}
