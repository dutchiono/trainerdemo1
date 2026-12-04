import "server-only";

import { createHash, createSign } from "node:crypto";
import { trainerWorkbook, type WorkbookIssue } from "./trainer-workbook";

type ServiceAccount = { client_email: string; private_key: string; token_uri?: string };
type SheetProperties = { sheetId: number; title: string; hidden?: boolean; gridProperties?: { rowCount?: number; columnCount?: number } };
type SpreadsheetMetadata = { spreadsheetId: string; properties?: { title?: string; timeZone?: string }; sheets?: { properties: SheetProperties }[] };
type ValueRange = { range: string; majorDimension?: string; values?: unknown[][] };
type ExpectedSheet = { id: number; title: string; range: string; kind: string; requiredColumnCount?: number };
export type WorkbookDefinition = { id: string; title: string; url: string; manifestVersion: string; sheets?: readonly ExpectedSheet[] };

function base64url(value: string | Buffer) {
  return Buffer.from(value).toString("base64url");
}

function credentials(): ServiceAccount | null {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  const encoded = process.env.GOOGLE_SERVICE_ACCOUNT_JSON_BASE64;
  if (!raw && !encoded) return null;
  const value = raw || Buffer.from(encoded!, "base64").toString("utf8");
  const parsed = JSON.parse(value) as Partial<ServiceAccount>;
  if (!parsed.client_email || !parsed.private_key) throw new Error("Google service account credentials are incomplete");
  return parsed as ServiceAccount;
}

export function googleSheetsConnection() {
  try {
    const account = credentials();
    return { configured: Boolean(account), serviceAccountEmail: account?.client_email || null, error: null };
  } catch (error) {
    return { configured: false, serviceAccountEmail: null, error: error instanceof Error ? error.message : "Invalid Google credentials" };
  }
}

async function accessToken(account: ServiceAccount) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = base64url(JSON.stringify({
    iss: account.client_email,
    scope: "https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.file",
    aud: account.token_uri || "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  }));
  const unsigned = `${header}.${claim}`;
  const signer = createSign("RSA-SHA256");
  signer.update(unsigned);
  const assertion = `${unsigned}.${signer.sign(account.private_key, "base64url")}`;
  const response = await fetch(account.token_uri || "https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Google authentication failed (${response.status})`);
  const data = await response.json() as { access_token?: string };
  if (!data.access_token) throw new Error("Google authentication returned no access token");
  return data.access_token;
}

async function googleGet<T>(path: string, token: string): Promise<T> {
  const response = await fetch(`https://sheets.googleapis.com/v4/${path}`, {
    headers: { authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!response.ok) {
    const body = await response.text();
    if (response.status === 403 || response.status === 404) throw new Error("Share the spreadsheet with the configured service account as Viewer");
    throw new Error(`Google Sheets request failed (${response.status}): ${body.slice(0, 160)}`);
  }
  return response.json() as Promise<T>;
}

export async function fetchWorkbookSnapshot(workbook: WorkbookDefinition) {
  const account = credentials();
  if (!account) throw new Error("Google Sheets credentials are not configured on the server");
  const token = await accessToken(account);
  const metadata = await googleGet<SpreadsheetMetadata>(`spreadsheets/${workbook.id}?includeGridData=false`, token);
  const expectedSheets = workbook.sheets || [];
  let values: { spreadsheetId: string; valueRanges?: ValueRange[] } = { spreadsheetId: workbook.id, valueRanges: [] };
  if (expectedSheets.length) {
    const query = new URLSearchParams({ valueRenderOption: "FORMULA", dateTimeRenderOption: "SERIAL_NUMBER" });
    for (const sheet of expectedSheets) query.append("ranges", `'${sheet.title.replaceAll("'", "''")}'!${sheet.range}`);
    values = await googleGet<{ spreadsheetId: string; valueRanges?: ValueRange[] }>(`spreadsheets/${workbook.id}/values:batchGet?${query}`, token);
  }

  const observed = new Map((metadata.sheets || []).map(({ properties }) => [properties.sheetId, properties]));
  const issues: WorkbookIssue[] = [];
  for (const expected of expectedSheets) {
    const actual = observed.get(expected.id);
    if (!actual) issues.push({ severity: "ERROR", code: "SHEET_MISSING", sheetId: expected.id, sheetName: expected.title, message: `Missing sheet: ${expected.title}` });
    else if (actual.title !== expected.title) issues.push({ severity: "ERROR", code: "SHEET_RENAMED", sheetId: expected.id, sheetName: actual.title, message: `${expected.title} was renamed to ${actual.title}` });
  }
  for (const actual of observed.values()) {
    if (expectedSheets.length && !expectedSheets.some((expected) => expected.id === actual.sheetId)) issues.push({ severity: "INFO", code: "SHEET_ADDED", sheetId: actual.sheetId, sheetName: actual.title, message: `New sheet detected: ${actual.title}` });
  }
  expectedSheets.forEach((expected, index) => {
    if (!expected.requiredColumnCount) return;
    const firstRow = values.valueRanges?.[index]?.values?.[0] || [];
    if (firstRow.length < expected.requiredColumnCount) issues.push({ severity: "WARNING", code: "COLUMNS_MISSING", sheetId: expected.id, sheetName: expected.title, message: `${expected.title} has ${firstRow.length} configured columns; ${expected.requiredColumnCount} are expected for automatic exercise lookups.`, details: { observedColumnCount: firstRow.length, expectedColumnCount: expected.requiredColumnCount } });
  });

  const snapshot = {
    spreadsheetId: metadata.spreadsheetId,
    title: metadata.properties?.title || workbook.title,
    timezone: metadata.properties?.timeZone || null,
    sheets: metadata.sheets?.map(({ properties }) => properties) || [],
    valueRanges: values.valueRanges || [],
  };
  const fingerprint = createHash("sha256").update(JSON.stringify(snapshot)).digest("hex");
  return { snapshot, fingerprint, issues };
}

export function fetchTrainerWorkbookSnapshot() {
  return fetchWorkbookSnapshot(trainerWorkbook);
}

export async function archiveGoogleSpreadsheet(fileId: string, folderId: string, title: string) {
  const account = credentials();
  if (!account) throw new Error("Google Sheets credentials are not configured on the server");
  const token = await accessToken(account);
  const response = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}/copy?supportsAllDrives=true`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ name: title, parents: [folderId] }),
    cache: "no-store",
  });
  if (!response.ok) {
    const body = await response.text();
    if (response.status === 403) throw new Error("Enable the Google Drive API and share the archive folder with the service account as Editor");
    throw new Error(`Google Drive archive failed (${response.status}): ${body.slice(0, 160)}`);
  }
  return response.json() as Promise<{ id: string; name: string; webViewLink?: string }>;
}
