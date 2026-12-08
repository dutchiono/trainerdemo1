import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { googleSheetsConnection } from "@/lib/sheets/google-sheets";
import {
  importCopyToApp,
  pushAppToCopy,
  syncMainToCopyAndApp,
} from "@/lib/sheets/sync-workbook";
import { importWorkoutBuilderSource } from "@/lib/sheets/sync-workout-builder";

const staffRoles = new Set(["OWNER", "ADMIN", "TRAINER", "ASSISTANT"]);
const schema = z.object({
  action: z.enum(["sync_main_to_copy_and_app", "import_copy_to_app", "push_app_to_copy", "import_workout_builder"]),
  sourceId: z.string().trim().min(1).optional(),
});

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user || !staffRoles.has(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const connection = googleSheetsConnection();
  if (!connection.configured) {
    return NextResponse.json(
      { error: connection.error || "Google Sheets credentials are not configured on the server" },
      { status: 503 },
    );
  }

  const parsed = schema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Unknown sync action" }, { status: 400 });
  }

  try {
    if (parsed.data.action === "import_workout_builder") {
      if (!parsed.data.sourceId) return NextResponse.json({ error: "Choose a workout-builder workbook." }, { status: 400 });
      const result = await importWorkoutBuilderSource(session.user.organizationId, session.user.id, parsed.data.sourceId);
      return NextResponse.json({
        ok: true,
        message: result.unchanged
          ? "Jon's workout-builder workbook has not changed."
          : `Imported ${result.exerciseCount} exercise records and ${result.sessionCount} sessions as a new program revision. Past workout logs were not changed.`,
        result,
      });
    }
    if (parsed.data.action === "sync_main_to_copy_and_app") {
      const result = await syncMainToCopyAndApp(session.user.organizationId, session.user.id);
      return NextResponse.json({
        ok: true,
        message: `Synced ${result.mainRows} exercises from Jon's Main → Copy (${result.copyRowsWritten} rows) and updated app library (${result.createdCount} added, ${result.updatedCount} updated, ${result.videoCount} videos).`,
        result,
      });
    }

    if (parsed.data.action === "import_copy_to_app") {
      const result = await importCopyToApp(session.user.organizationId, session.user.id);
      return NextResponse.json({
        ok: true,
        message: `Imported ${result.sheetRows} exercises from Copy → App (${result.createdCount} added, ${result.updatedCount} updated, ${result.videoCount} videos).`,
        result,
      });
    }

    const result = await pushAppToCopy(session.user.organizationId, session.user.id);
    return NextResponse.json({
      ok: true,
      message: `Pushed ${result.rowsWritten} exercises from App → Copy sheet.`,
      result,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Spreadsheet sync failed" },
      { status: 502 },
    );
  }
}
