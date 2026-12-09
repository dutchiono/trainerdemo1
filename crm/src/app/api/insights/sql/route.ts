import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { Pool } from "pg";
import { z } from "zod";
import { authOptions } from "@/lib/auth";

const schema = z.object({ sql: z.string().trim().min(1).max(12000) });

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user || session.user.role === "CLIENT") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (!process.env.READONLY_DATABASE_URL) return NextResponse.json({ error: "Read-only SQL is not configured on this server yet." }, { status: 503 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Enter a query" }, { status: 400 });
  const sql = parsed.data.sql.replace(/;\s*$/, "");
  if (!/^\s*(select|with)\b/i.test(sql) || /;/.test(sql)) return NextResponse.json({ error: "Only one SELECT or WITH query is allowed." }, { status: 400 });
  const pool = new Pool({ connectionString: process.env.READONLY_DATABASE_URL, max: 1, statement_timeout: 5000, query_timeout: 6000 });
  try {
    const result = await pool.query({ text: sql, rowMode: "array" });
    return NextResponse.json({ columns: result.fields.map((field) => field.name), rows: result.rows.slice(0, 500), truncated: result.rowCount !== null && result.rowCount > 500 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Query failed" }, { status: 400 });
  } finally {
    await pool.end();
  }
}
