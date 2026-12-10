import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const schema = z.object({
  name: z.string().trim().min(1).max(120),
  kind: z.enum(["NUTRITION", "HABIT"]),
  description: z.string().trim().max(2000).optional(),
  durationWeeks: z.coerce.number().int().min(1).max(260),
});

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user || session.user.role === "CLIENT") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Check the program details" }, { status: 400 });
  return NextResponse.json(await prisma.program.create({ data: { ...parsed.data, organizationId: session.user.organizationId, createdById: session.user.id, status: "ACTIVE" } }), { status: 201 });
}
