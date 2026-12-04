#!/usr/bin/env node
/**
 * Daily backup for Trainer Jon CRM:
 * 1. Creates a compressed PostgreSQL dump (pg_dump | gzip) + structured JSON export
 *    in BACKUP_DIR (default: /srv/miono/apps/jontrainer/shared/backups) with 30-day retention.
 * 2. If GOOGLE_BACKUP_DRIVE_FOLDER_ID is set, uploads both files to Google Drive
 *    (and prunes Drive backups older than 30 days).
 * 3. If GOOGLE_BACKUP_SHEET_ID is set, refreshes human-readable backup tabs
 *    (Backup Status, Clients, Services, Subscriptions, Invoices, Payments, Onboarding)
 *    in that Google Sheet — works on personal Gmail with zero service-account quota issues.
 */

import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { Pool } from "pg";

const RETENTION_DAYS = Number(process.env.BACKUP_RETENTION_DAYS || 30);
const BACKUP_DIR =
  process.env.BACKUP_DIR || "/srv/miono/apps/jontrainer/shared/backups";
const DATABASE_URL = process.env.DATABASE_URL;
const DRIVE_FOLDER_ID = (process.env.GOOGLE_BACKUP_DRIVE_FOLDER_ID || "").trim();
const BACKUP_SHEET_ID = (process.env.GOOGLE_BACKUP_SHEET_ID || "").trim();

function log(msg) {
  console.log(`[${new Date().toISOString()}] ${msg}`);
}

function dateStamp() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function getGoogleAccount() {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  const encoded = process.env.GOOGLE_SERVICE_ACCOUNT_JSON_BASE64;
  if (!raw && !encoded) return null;
  const parsed = JSON.parse(raw || Buffer.from(encoded, "base64").toString("utf8"));
  if (!parsed.client_email || !parsed.private_key) return null;
  return parsed;
}

async function getGoogleAccessToken(account) {
  const now = Math.floor(Date.now() / 1000);
  const b64 = (s) => Buffer.from(s).toString("base64url");
  const header = b64(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64(
    JSON.stringify({
      iss: account.client_email,
      scope:
        "https://www.googleapis.com/auth/drive https://www.googleapis.com/auth/spreadsheets",
      aud: account.token_uri || "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    }),
  );
  const unsigned = `${header}.${claim}`;
  const sig = crypto
    .createSign("RSA-SHA256")
    .update(unsigned)
    .sign(account.private_key, "base64url");

  const res = await fetch(account.token_uri || "https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${sig}`,
    }),
  });
  if (!res.ok) {
    throw new Error(`Google OAuth failed (${res.status}): ${await res.text()}`);
  }
  const data = await res.json();
  return data.access_token;
}

async function uploadBufferToDrive(token, folderId, fileName, mimeType, buffer) {
  const boundary = `----jontrainerbackup${Date.now()}`;
  const metadata = JSON.stringify({
    name: fileName,
    parents: [folderId],
    mimeType,
  });

  const head = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
      `--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
  );
  const tail = Buffer.from(`\r\n--${boundary}--`);
  const body = Buffer.concat([head, buffer, tail]);

  const res = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true",
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": `multipart/related; boundary=${boundary}`,
      },
      body,
    },
  );
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Drive upload failed (${res.status}): ${text.slice(0, 300)}`);
  }
  return res.json();
}

async function pruneOldDriveBackups(token, folderId, keepDays) {
  const cutoff = new Date(Date.now() - keepDays * 86400 * 1000).toISOString();
  const q = encodeURIComponent(
    `'${folderId}' in parents and trashed = false and name contains 'jontrainer-' and createdTime < '${cutoff}'`,
  );
  const listRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&includeItemsFromAllDrives=true&supportsAllDrives=true&fields=files(id,name)`,
    { headers: { authorization: `Bearer ${token}` } },
  );
  if (!listRes.ok) return;
  const { files = [] } = await listRes.json();
  for (const file of files) {
    await fetch(
      `https://www.googleapis.com/drive/v3/files/${file.id}?supportsAllDrives=true`,
      { method: "DELETE", headers: { authorization: `Bearer ${token}` } },
    );
    log(`Pruned old Drive backup: ${file.name}`);
  }
}

async function syncLedgerToGoogleSheet(token, spreadsheetId, snapshot) {
  const metaRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=sheets.properties.title`,
    { headers: { authorization: `Bearer ${token}` } },
  );
  if (!metaRes.ok) {
    throw new Error(`Cannot access backup spreadsheet (${metaRes.status}): ${await metaRes.text()}`);
  }
  const meta = await metaRes.json();
  const existingTitles = new Set(
    (meta.sheets || []).map((s) => s.properties?.title).filter(Boolean),
  );

  const fmtMoney = (cents) =>
    cents == null ? "" : `$${(Number(cents) / 100).toFixed(2)}`;
  const fmtDate = (val) => (val ? new Date(val).toISOString().slice(0, 10) : "");

  const tabs = [
    {
      title: "Backup Status",
      rows: [
        ["Metric", "Value"],
        ["Last Backup (UTC)", snapshot.generatedAt],
        ["Clients", snapshot.clients.length],
        ["Active Services", snapshot.services.filter((s) => s.active).length],
        ["Subscriptions", snapshot.subscriptions.length],
        ["Invoices", snapshot.invoices.length],
        ["Payments", snapshot.payments.length],
        [
          "Total Collected",
          fmtMoney(snapshot.invoices.reduce((sum, i) => sum + Number(i.amountPaidCents || 0), 0)),
        ],
        [
          "Total Outstanding",
          fmtMoney(
            snapshot.invoices
              .filter((i) => ["OPEN", "PARTIAL", "PAST_DUE"].includes(i.status))
              .reduce((sum, i) => sum + Math.max(0, Number(i.totalCents) - Number(i.amountPaidCents)), 0),
          ),
        ],
      ],
    },
    {
      title: "Clients",
      rows: [
        ["ID", "Name", "Email", "Phone", "Status", "Joined", "Onboarding Signed"],
        ...snapshot.clients.map((c) => [
          c.id,
          `${c.firstName} ${c.lastName}`.trim(),
          c.email || "",
          c.phone || "",
          c.status,
          fmtDate(c.joinedAt || c.createdAt),
          c.agreementSignedAt ? fmtDate(c.agreementSignedAt) : "",
        ]),
      ],
    },
    {
      title: "Services",
      rows: [
        ["ID", "Name", "Type", "Monthly / Base", "Yearly Price", "Yearly Discount %", "Active"],
        ...snapshot.services.map((s) => [
          s.id,
          s.name,
          s.recurring ? "Recurring" : "One-time",
          fmtMoney(s.priceCents),
          s.yearlyPriceCents ? fmtMoney(s.yearlyPriceCents) : "",
          s.yearlyDiscountPercent ?? "",
          s.active ? "Yes" : "No",
        ]),
      ],
    },
    {
      title: "Subscriptions",
      rows: [
        ["ID", "Client", "Plan", "Interval", "Rate", "Discount %", "Status", "Next Renewal"],
        ...snapshot.subscriptions.map((s) => [
          s.id,
          s.clientName,
          s.planName,
          s.interval,
          fmtMoney(s.amountCents),
          s.discountPercent ?? "",
          s.status,
          fmtDate(s.currentPeriodEnd),
        ]),
      ],
    },
    {
      title: "Invoices",
      rows: [
        ["Number", "Client", "Items", "Subtotal", "Discount", "Total", "Paid", "Balance", "Status", "Due", "Paid On"],
        ...snapshot.invoices.map((inv) => [
          inv.number,
          inv.clientName,
          inv.itemsSummary || "",
          fmtMoney(inv.subtotalCents),
          fmtMoney(inv.discountCents),
          fmtMoney(inv.totalCents),
          fmtMoney(inv.amountPaidCents),
          fmtMoney(Math.max(0, Number(inv.totalCents) - Number(inv.amountPaidCents))),
          inv.status,
          fmtDate(inv.dueAt),
          fmtDate(inv.paidAt),
        ]),
      ],
    },
    {
      title: "Payments",
      rows: [
        ["ID", "Invoice", "Client", "Method", "Amount", "Status", "Paid At", "Note"],
        ...snapshot.payments.map((p) => [
          p.id,
          p.invoiceNumber,
          p.clientName,
          p.method,
          fmtMoney(p.amountCents),
          p.status,
          fmtDate(p.paidAt || p.createdAt),
          p.note || p.failureMessage || "",
        ]),
      ],
    },
    {
      title: "Onboarding & Goals",
      rows: [
        ["Client", "Horizon", "Goal", "Measurement", "Target Date", "Status"],
        ...snapshot.goals.map((g) => [
          g.clientName,
          g.horizon,
          g.title,
          g.measurement || "",
          fmtDate(g.targetDate),
          g.status,
        ]),
      ],
    },
  ];

  // Ensure all required tabs exist
  const missingTabs = tabs.filter((t) => !existingTitles.has(t.title));
  if (missingTabs.length > 0) {
    const batchRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          requests: missingTabs.map((t) => ({ addSheet: { properties: { title: t.title } } })),
        }),
      },
    );
    if (!batchRes.ok) {
      throw new Error(`Could not create backup tabs (${batchRes.status}): ${await batchRes.text()}`);
    }
  }

  for (const tab of tabs) {
    const range = encodeURIComponent(`'${tab.title}'!A1:Z5000`);
    await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}:clear`,
      {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: "{}",
      },
    );
    const putRange = encodeURIComponent(`'${tab.title}'!A1`);
    const putRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${putRange}?valueInputOption=USER_ENTERED`,
      {
        method: "PUT",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({ majorDimension: "ROWS", values: tab.rows }),
      },
    );
    if (!putRes.ok) {
      throw new Error(`Failed writing tab ${tab.title} (${putRes.status}): ${await putRes.text()}`);
    }
  }
}

async function queryBusinessSnapshot() {
  const pool = new Pool({ connectionString: DATABASE_URL });
  try {
    const [clientsRes, servicesRes, subsRes, invoicesRes, paymentsRes, goalsRes] =
      await Promise.all([
        pool.query(`
          SELECT c.id, c."firstName", c."lastName", c.email, c.phone, c.status,
                 c."joinedAt", c."createdAt", oa."acknowledgedAt" AS "agreementSignedAt"
          FROM "Client" c
          LEFT JOIN "OnboardingAgreement" oa ON oa."clientId" = c.id
          ORDER BY c."lastName", c."firstName"
        `),
        pool.query(`
          SELECT id, name, description, "priceCents", "yearlyPriceCents",
                 "yearlyDiscountPercent", recurring, active
          FROM "Service"
          ORDER BY "sortOrder", name
        `),
        pool.query(`
          SELECT s.id, (c."firstName" || ' ' || c."lastName") AS "clientName",
                 s."planName", s.interval, s."amountCents", s."baseAmountCents",
                 s."discountPercent", s.status, s."currentPeriodEnd", s."cancelAtPeriodEnd"
          FROM "Subscription" s
          JOIN "Client" c ON c.id = s."clientId"
          ORDER BY s."createdAt" DESC
        `),
        pool.query(`
          SELECT i.id, i.number, (c."firstName" || ' ' || c."lastName") AS "clientName",
                 i."subtotalCents", i."discountCents", i."discountLabel",
                 i."totalCents", i."amountPaidCents", i.status, i."dueAt", i."paidAt",
                 COALESCE(
                   (SELECT string_agg(li.quantity || 'x ' || li.description, ', ' ORDER BY li."sortOrder")
                    FROM "InvoiceLineItem" li WHERE li."invoiceId" = i.id),
                   ''
                 ) AS "itemsSummary"
          FROM "Invoice" i
          JOIN "Client" c ON c.id = i."clientId"
          ORDER BY i."createdAt" DESC
        `),
        pool.query(`
          SELECT p.id, i.number AS "invoiceNumber",
                 (c."firstName" || ' ' || c."lastName") AS "clientName",
                 p.method, p."amountCents", p.status, p."paidAt", p."createdAt",
                 p.note, p."failureMessage"
          FROM "Payment" p
          JOIN "Invoice" i ON i.id = p."invoiceId"
          JOIN "Client" c ON c.id = i."clientId"
          ORDER BY p."createdAt" DESC
        `),
        pool.query(`
          SELECT g.id, (c."firstName" || ' ' || c."lastName") AS "clientName",
                 g.horizon, g.title, g.measurement, g."targetDate", g.status
          FROM "AthleteGoal" g
          JOIN "Client" c ON c.id = g."clientId"
          ORDER BY c."lastName", g.horizon, g."sortOrder"
        `),
      ]);

    return {
      generatedAt: new Date().toISOString(),
      clients: clientsRes.rows,
      services: servicesRes.rows,
      subscriptions: subsRes.rows,
      invoices: invoicesRes.rows,
      payments: paymentsRes.rows,
      goals: goalsRes.rows,
    };
  } finally {
    await pool.end();
  }
}

async function main() {
  if (!DATABASE_URL) {
    throw new Error("DATABASE_URL is required");
  }

  fs.mkdirSync(BACKUP_DIR, { recursive: true, mode: 0o700 });
  const stamp = dateStamp();
  const sqlGzPath = path.join(BACKUP_DIR, `jontrainer-db-${stamp}.sql.gz`);
  const ledgerGzPath = path.join(BACKUP_DIR, `jontrainer-ledger-${stamp}.json.gz`);

  // 1. PostgreSQL dump
  log("Running pg_dump...");
  const sqlDump = execFileSync("pg_dump", ["--no-owner", "--no-privileges", DATABASE_URL], {
    maxBuffer: 128 * 1024 * 1024,
  });
  const sqlGz = zlib.gzipSync(sqlDump, { level: 9 });
  fs.writeFileSync(sqlGzPath, sqlGz, { mode: 0o600 });
  log(`Saved local DB dump: ${sqlGzPath} (${(sqlGz.length / 1024).toFixed(1)} KB)`);

  // 2. Structured CRM & billing ledger snapshot
  const snapshot = await queryBusinessSnapshot();
  const ledgerGz = zlib.gzipSync(Buffer.from(JSON.stringify(snapshot, null, 2)), { level: 9 });
  fs.writeFileSync(ledgerGzPath, ledgerGz, { mode: 0o600 });
  log(
    `Saved local ledger snapshot: ${ledgerGzPath} (${snapshot.clients.length} clients, ${snapshot.invoices.length} invoices, ${snapshot.subscriptions.length} subscriptions)`,
  );

  // 3. Prune local backups older than RETENTION_DAYS
  const cutoffMs = Date.now() - RETENTION_DAYS * 86400 * 1000;
  for (const name of fs.readdirSync(BACKUP_DIR)) {
    if (!name.startsWith("jontrainer-")) continue;
    const full = path.join(BACKUP_DIR, name);
    const stat = fs.statSync(full);
    if (stat.mtimeMs < cutoffMs) {
      fs.unlinkSync(full);
      log(`Pruned old local backup: ${name}`);
    }
  }

  // 4. Push off-server to Google Drive / Google Sheets
  const account = getGoogleAccount();
  if (!account) {
    log("GOOGLE_SERVICE_ACCOUNT_JSON_BASE64 not set; skipping Google off-server sync.");
    return;
  }

  if (!DRIVE_FOLDER_ID && !BACKUP_SHEET_ID) {
    log(
      `No Google target configured yet. Share a Google Sheet (GOOGLE_BACKUP_SHEET_ID) or Shared Drive folder (GOOGLE_BACKUP_DRIVE_FOLDER_ID) with ${account.client_email} as Editor.`,
    );
    return;
  }

  const token = await getGoogleAccessToken(account);

  if (DRIVE_FOLDER_ID) {
    try {
      const dbUp = await uploadBufferToDrive(
        token,
        DRIVE_FOLDER_ID,
        `jontrainer-db-${stamp}.sql.gz`,
        "application/gzip",
        sqlGz,
      );
      const ledgerUp = await uploadBufferToDrive(
        token,
        DRIVE_FOLDER_ID,
        `jontrainer-ledger-${stamp}.json.gz`,
        "application/gzip",
        ledgerGz,
      );
      log(`Uploaded to Google Drive folder ${DRIVE_FOLDER_ID}: ${dbUp.name}, ${ledgerUp.name}`);
      await pruneOldDriveBackups(token, DRIVE_FOLDER_ID, RETENTION_DAYS);
    } catch (err) {
      log(`WARN: Drive folder upload skipped/failed: ${err.message}`);
    }
  }

  if (BACKUP_SHEET_ID) {
    await syncLedgerToGoogleSheet(token, BACKUP_SHEET_ID, snapshot);
    log(`Synced human-readable backup tabs to Google Sheet ${BACKUP_SHEET_ID}`);
  }

  log("Daily backup completed cleanly.");
}

main().catch((err) => {
  console.error(`[${new Date().toISOString()}] BACKUP ERROR:`, err);
  process.exit(1);
});
