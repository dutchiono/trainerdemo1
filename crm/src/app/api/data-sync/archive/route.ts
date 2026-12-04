import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { archiveGoogleSpreadsheet } from "@/lib/sheets/google-sheets";

const staffRoles = new Set(["OWNER", "ADMIN", "TRAINER", "ASSISTANT"]);
const schema = z.object({ sourceId: z.string().cuid() });

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user || !staffRoles.has(session.user.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Workbook is required" }, { status: 400 });
  const source = await prisma.externalDataSource.findFirst({ where: { id: parsed.data.sourceId, organizationId: session.user.organizationId } });
  if (!source || source.sourceRole !== "HUMAN_MIRROR") return NextResponse.json({ error: "Only the human-readable server mirror can be archived." }, { status: 400 });
  if (!source.driveFolderId) return NextResponse.json({ error: "Assign the Drive archive folder first." }, { status: 400 });
  const timestamp = new Intl.DateTimeFormat("en-CA", { dateStyle: "short", timeStyle: "short", timeZone: "America/New_York", hour12: false }).format(new Date()).replace(/[/:,]/g, "-");
  try {
    const archive = await archiveGoogleSpreadsheet(source.externalId, source.driveFolderId, `${source.title} archive ${timestamp}`);
    await prisma.spreadsheetArchive.create({ data: { sourceId: source.id, driveFileId: archive.id, title: archive.name, createdById: session.user.id } });
    return NextResponse.json({ id: archive.id, title: archive.name });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Archive failed" }, { status: 502 });
  }
}
