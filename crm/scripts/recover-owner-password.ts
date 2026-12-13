import { createHash, timingSafeEqual } from "node:crypto";
import { compare, hash } from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const identifier = /^[A-Za-z0-9_-]{8,64}$/;
const [organizationId, ownerId, identityPin, ...extra] = process.argv.slice(2);
const inputDsn = process.env.DATABASE_URL;
let prisma: PrismaClient | undefined;

async function readPassword() {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    const bytes = Buffer.from(chunk);
    size += bytes.length;
    if (size > 73) throw new Error("invalid input length");
    chunks.push(bytes);
  }
  const raw = Buffer.concat(chunks);
  try {
    if (raw.at(-1) !== 10) throw new Error("expected one terminated record");
    const value = new TextDecoder("utf-8", { fatal: true }).decode(raw.subarray(0, -1));
    if ([...value].length < 20 || /[\u0000-\u001f\u007f]/.test(value)) throw new Error("invalid password");
    return value;
  } finally {
    for (const chunk of chunks) chunk.fill(0);
    raw.fill(0);
  }
}

async function run() {
  if (extra.length || !identifier.test(organizationId || "") || !identifier.test(ownerId || "") ||
      !/^[0-9a-f]{64}$/.test(identityPin || "") || !inputDsn || process.stdin.isTTY) {
    throw new Error("invalid request");
  }
  const url = new URL(inputDsn);
  if (!["postgres:", "postgresql:"].includes(url.protocol) || url.hostname !== "127.0.0.1" ||
      !url.port || !url.username || !/^\/[A-Za-z0-9_-]+$/.test(url.pathname) || url.hash ||
      (url.search !== "" && url.search !== "?schema=public")) throw new Error("unexpected database target");

  const password = await readPassword();
  prisma = new PrismaClient({ adapter: new PrismaPg(inputDsn) });
  const nextHash = await hash(password, 12);
  await prisma.$transaction(async (tx) => {
    // Bind to the authenticated PostgreSQL principal and database, not just the URL.
    const rows = await tx.$queryRaw<{ role: string; db: string }[]>`
      SELECT current_user::text AS role, current_database()::text AS db
    `;
    if (rows.length !== 1) throw new Error("database identity unavailable");
    const actual = createHash("sha256").update(rows[0].role).update("\0").update(rows[0].db).digest();
    if (!timingSafeEqual(Buffer.from(identityPin, "hex"), actual)) throw new Error("database identity mismatch");

    const owner = await tx.user.findFirst({
      where: { id: ownerId, organizationId, role: "OWNER", isActive: true },
      select: { id: true, authVersion: true, passwordHash: true },
    });
    if (!owner || await compare(password, owner.passwordHash)) throw new Error("owner unavailable or password unchanged");
    const changed = await tx.user.updateMany({
      where: { id: owner.id, organizationId, role: "OWNER", isActive: true, authVersion: owner.authVersion,
        passwordHash: owner.passwordHash },
      data: { passwordHash: nextHash, authVersion: { increment: 1 } },
    });
    if (changed.count !== 1) throw new Error("owner changed concurrently");
    await tx.auditEvent.create({
      data: { organizationId, actorId: null, action: "owner.password.operator_reset", entityType: "User",
        entityId: owner.id, metadata: { method: "independent-operator" } },
    });
  }, { timeout: 10000 });
  process.stdout.write("Trainer OWNER password replaced; prior sessions revoked.\n");
}

run().catch(() => {
  // Never leak a credential, hash, DSN, URL parser input or driver exception.
  process.stderr.write("Trainer OWNER recovery refused.\n");
  process.exitCode = 1;
}).finally(() => prisma?.$disconnect().catch(() => { process.exitCode = 1; }));
