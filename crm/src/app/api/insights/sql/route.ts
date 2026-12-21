import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { authOptions } from "@/lib/auth";
import { canRunInsightSql, parseInsightSql } from "@/lib/insights-sql";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  const actor = (await getServerSession(authOptions))?.user;
  if (!actor?.organizationId || !actor.id || !canRunInsightSql(actor.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: "Enter a query." }, { status: 400 });
  }
  const submitted = input && typeof input === "object" && "sql" in input ? input.sql : null;
  const query = typeof submitted === "string" && parseInsightSql(submitted);
  if (!query) {
    return NextResponse.json({ error: "Use a report example. You can add a matching WHERE filter, change the sort, or set a LIMIT from 1 to 500." }, { status: 400 });
  }

  const trainerScope = actor.role === "TRAINER" ? Prisma.sql`AND c."assignedTrainerId" = ${actor.id}` : Prisma.empty;
  const orgScope = Prisma.sql`p."organizationId" = ${actor.organizationId}
    AND c."organizationId" = ${actor.organizationId} ${trainerScope}`;
  const sort = query.order === "ASC" ? Prisma.sql`ASC` : Prisma.sql`DESC`;
  const eventFilter = query.filter === undefined ? Prisma.empty : Prisma.sql`AND e."type" = ${query.filter}`;
  const statusFilter = query.filter === undefined ? Prisma.empty : Prisma.sql`AND a."status"::text = ${query.filter}`;
  const relation = Prisma.sql`FROM "ProgramAssignment" a
    JOIN "Program" p ON p."id" = a."programId"
    JOIN "Client" c ON c."id" = a."clientId"`;

  try {
    const rows = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SET TRANSACTION READ ONLY`;
      await tx.$executeRaw`SET LOCAL statement_timeout = '5s'`;
      return query.dimension === "type"
        ? tx.$queryRaw<{ label: string; count: bigint }[]>`SELECT e."type" AS label, COUNT(*) AS count
          ${relation} JOIN "ProgramAssignmentEvent" e ON e."programAssignmentId" = a."id"
          WHERE ${orgScope} ${eventFilter}
          GROUP BY e."type" ORDER BY count ${sort}, label ASC LIMIT ${query.limit + 1}`
        : tx.$queryRaw<{ label: string; count: bigint }[]>`SELECT a."status"::text AS label, COUNT(*) AS count
          ${relation} WHERE ${orgScope} ${statusFilter}
          GROUP BY a."status" ORDER BY count ${sort}, label ASC LIMIT ${query.limit + 1}`;
    }, { maxWait: 1500, timeout: 6500 });
    return NextResponse.json({
      columns: [query.dimension, "count"],
      rows: rows.slice(0, query.limit).map(({ label, count }) => [label, count.toString()]),
      truncated: rows.length > query.limit,
    });
  } catch {
    return NextResponse.json({ error: "The report could not finish. Try again or narrow the query." }, { status: 503 });
  }
}
