import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { hash } from "bcryptjs";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const schema = z.object({ name: z.string().trim().min(1).max(100), email: z.string().trim().toLowerCase().email(), role: z.enum(["ADMIN", "TRAINER", "ASSISTANT"]), password: z.string().min(8).max(200) });

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user || !["OWNER", "ADMIN"].includes(session.user.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Check the team member details" }, { status: 400 });
  if (await prisma.user.findUnique({ where: { email: parsed.data.email } })) return NextResponse.json({ error: "That email already exists" }, { status: 409 });
  const user = await prisma.user.create({ data: { organizationId: session.user.organizationId, name: parsed.data.name, email: parsed.data.email, role: parsed.data.role, passwordHash: await hash(parsed.data.password, 12) } });
  return NextResponse.json({ id: user.id, name: user.name, email: user.email, role: user.role }, { status: 201 });
}
