import "server-only";

import { createHash, createSign } from "node:crypto";
import ExcelJS from "exceljs";
import { trainerWorkbook, trainerWorkbookSource, type WorkbookIssue } from "./trainer-workbook";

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
    scope: "https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive",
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

async function googleRequest<T>(path: string, token: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`https://sheets.googleapis.com/v4/${path}`, {
    ...init,
    headers: { authorization: `Bearer ${token}`, ...(init?.headers || {}) },
    cache: "no-store",
  });
  if (!response.ok) {
    const body = await response.text();
    if (response.status === 403 || response.status === 404) throw new Error("Share the spreadsheet with the configured service account (Viewer on Main, Editor on Copy)");
    throw new Error(`Google Sheets request failed (${response.status}): ${body.slice(0, 200)}`);
  }
  return response.json() as Promise<T>;
}

function googleGet<T>(path: string, token: string): Promise<T> {
  return googleRequest<T>(path, token);
}

async function driveRequest(path: string, token: string) {
  const response = await fetch(`https://www.googleapis.com/drive/v3/${path}`, {
    headers: { authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!response.ok) {
    if (response.status === 403 || response.status === 404) throw new Error("Share the Drive file with the configured service account as Viewer.");
    throw new Error(`Google Drive request failed (${response.status}): ${(await response.text()).slice(0, 200)}`);
  }
  return response;
}

function officeCellValue(value: ExcelJS.CellValue): unknown {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString();
  if (typeof value !== "object") return value;
  if ("result" in value) return officeCellValue(value.result as ExcelJS.CellValue);
  if ("text" in value) return value.text;
  if ("richText" in value) return value.richText.map((part) => part.text).join("");
  if ("error" in value) return value.error;
  return String(value);
}

function officeSheetRows(sheet: ExcelJS.Worksheet, maxRow: number, maxColumn: number) {
  const rows: unknown[][] = [];
  for (let rowNumber = 1; rowNumber <= Math.min(sheet.rowCount, maxRow); rowNumber += 1) {
    const row: unknown[] = [];
    for (let columnNumber = 1; columnNumber <= maxColumn; columnNumber += 1) {
      row.push(officeCellValue(sheet.getCell(rowNumber, columnNumber).value));
    }
    while (row.length && String(row.at(-1) ?? "").trim() === "") row.pop();
    rows.push(row);
  }
  while (rows.length && !rows.at(-1)?.length) rows.pop();
  return rows;
}

async function fetchOfficeWorkbookSnapshot(workbook: WorkbookDefinition, token: string) {
  const metadataResponse = await driveRequest(`files/${workbook.id}?fields=id,name,mimeType,modifiedTime,md5Checksum,size`, token);
  const file = await metadataResponse.json() as { id: string; name: string; mimeType: string; modifiedTime?: string; md5Checksum?: string; size?: string };
  const contentResponse = await driveRequest(`files/${workbook.id}?alt=media`, token);
  const content = Buffer.from(await contentResponse.arrayBuffer());
  const officeWorkbook = new ExcelJS.Workbook();
  await officeWorkbook.xlsx.load(content as unknown as Parameters<typeof officeWorkbook.xlsx.load>[0]);
  const rangeDefinitions: Record<string, { range: string; maxRow: number; maxColumn: number }> = {
    "start here": { range: "A1:H60", maxRow: 60, maxColumn: 8 },
    "exercise library": { range: "A1:J300", maxRow: 300, maxColumn: 10 },
    "session 1": { range: "A1:M40", maxRow: 40, maxColumn: 13 },
    "session 2": { range: "A1:M40", maxRow: 40, maxColumn: 13 },
    "session 3": { range: "A1:M40", maxRow: 40, maxColumn: 13 },
    "session 4": { range: "A1:M40", maxRow: 40, maxColumn: 13 },
    "lists": { range: "A1:P80", maxRow: 80, maxColumn: 16 },
  };
  const sheets = officeWorkbook.worksheets.map((sheet) => ({ sheetId: sheet.id, title: sheet.name, gridProperties: { rowCount: sheet.rowCount, columnCount: sheet.columnCount } }));
  const valueRanges = officeWorkbook.worksheets.flatMap((sheet) => {
    const definition = rangeDefinitions[sheet.name.toLowerCase()];
    return definition ? [{ range: `'${sheet.name.replaceAll("'", "''")}'!${definition.range}`, majorDimension: "ROWS", values: officeSheetRows(sheet, definition.maxRow, definition.maxColumn) }] : [];
  });
  const issues: WorkbookIssue[] = [];
  for (const required of ["exercise library", "session 1", "session 2", "session 3", "session 4"]) {
    if (!officeWorkbook.worksheets.some((sheet) => sheet.name.toLowerCase() === required)) issues.push({ severity: "ERROR", code: "SHEET_MISSING", sheetName: required, message: `Missing sheet: ${required}` });
  }
  const snapshot = { spreadsheetId: file.id, title: file.name || workbook.title, timezone: null, sheets, valueRanges, officeFile: true, modifiedTime: file.modifiedTime || null };
  const fingerprint = createHash("sha256").update(JSON.stringify({ snapshot, md5Checksum: file.md5Checksum, size: file.size })).digest("hex");
  return { snapshot, fingerprint, issues };
}

export async function readSheetRanges(
  spreadsheetId: string,
  ranges: string[],
  valueRenderOption: "FORMATTED_VALUE" | "UNFORMATTED_VALUE" | "FORMULA" = "FORMATTED_VALUE",
): Promise<ValueRange[]> {
  const account = credentials();
  if (!account) throw new Error("Google Sheets credentials are not configured on the server");
  if (!ranges.length) return [];
  const token = await accessToken(account);
  const query = new URLSearchParams({ valueRenderOption });
  for (const range of ranges) query.append("ranges", range);
  const data = await googleGet<{ valueRanges?: ValueRange[] }>(
    `spreadsheets/${spreadsheetId}/values:batchGet?${query}`,
    token,
  );
  return data.valueRanges || [];
}

export async function writeSheetRange(
  spreadsheetId: string,
  range: string,
  values: (string | number)[][],
) {
  if (spreadsheetId === trainerWorkbookSource.id) {
    throw new Error("Safety lock: writing to Jon's Main template is disabled. Only the working Copy can be updated.");
  }
  const account = credentials();
  if (!account) throw new Error("Google Sheets credentials are not configured on the server");
  const token = await accessToken(account);
  const encoded = encodeURIComponent(range);
  return googleRequest<{ updatedCells?: number; updatedRows?: number }>(
    `spreadsheets/${spreadsheetId}/values/${encoded}?valueInputOption=USER_ENTERED`,
    token,
    {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ range, majorDimension: "ROWS", values }),
    },
  );
}

export async function clearSheetRange(spreadsheetId: string, range: string) {
  if (spreadsheetId === trainerWorkbookSource.id) {
    throw new Error("Safety lock: clearing Jon's Main template is disabled. Only the working Copy can be updated.");
  }
  const account = credentials();
  if (!account) throw new Error("Google Sheets credentials are not configured on the server");
  const token = await accessToken(account);
  const encoded = encodeURIComponent(range);
  return googleRequest<Record<string, unknown>>(
    `spreadsheets/${spreadsheetId}/values/${encoded}:clear`,
    token,
    { method: "POST", headers: { "content-type": "application/json" }, body: "{}" },
  );
}

function headerColumnCount(rows: unknown[][] | undefined): number {
  if (!rows?.length) return 0;
  for (const row of rows.slice(0, 5)) {
    const joined = row.map((cell) => String(cell ?? "").trim().toLowerCase()).join("|");
    if (joined.includes("exercise") && (joined.includes("video") || joined.includes("no.") || joined.includes("notes"))) {
      return row.filter((cell) => String(cell ?? "").trim() !== "").length;
    }
  }
  return rows[0]?.length || 0;
}

export async function fetchWorkbookSnapshot(workbook: WorkbookDefinition) {
  const account = credentials();
  if (!account) throw new Error("Google Sheets credentials are not configured on the server");
  const token = await accessToken(account);
  let metadata: SpreadsheetMetadata;
  try {
    metadata = await googleGet<SpreadsheetMetadata>(`spreadsheets/${workbook.id}?includeGridData=false`, token);
  } catch (error) {
    if (error instanceof Error && error.message.includes("not supported for this document")) return fetchOfficeWorkbookSnapshot(workbook, token);
    throw error;
  }
  const liveSheets = metadata.sheets?.map(({ properties }) => properties) || [];

  // Match known template sheets on both the Copy and Jon's Main workbook so cell values are always read
  let expectedSheets: readonly ExpectedSheet[] = workbook.sheets?.length
    ? workbook.sheets
    : trainerWorkbook.sheets.filter((known) =>
        liveSheets.some(
          (live) => live.sheetId === known.id || live.title.toLowerCase() === known.title.toLowerCase(),
        ),
      );

  const workoutBuilderRanges: Record<string, Omit<ExpectedSheet, "id" | "title">> = {
    "start here": { range: "A1:H60", kind: "Workout builder instructions" },
    "exercise library": { range: "A1:J300", kind: "Exercise library" },
    "session 1": { range: "A1:M40", kind: "Workout session" },
    "session 2": { range: "A1:M40", kind: "Workout session" },
    "session 3": { range: "A1:M40", kind: "Workout session" },
    "session 4": { range: "A1:M40", kind: "Workout session" },
    "lists": { range: "A1:P80", kind: "Dropdown helpers" },
  };
  const builderSheets = liveSheets.filter((sheet) => workoutBuilderRanges[sheet.title.toLowerCase()]);
  if (!workbook.sheets?.length && builderSheets.some((sheet) => sheet.title.toLowerCase() === "exercise library") && builderSheets.some((sheet) => sheet.title.toLowerCase() === "session 1")) {
    expectedSheets = builderSheets.map((sheet) => ({ id: sheet.sheetId, title: sheet.title, ...workoutBuilderRanges[sheet.title.toLowerCase()] }));
  }

  let values: { spreadsheetId: string; valueRanges?: ValueRange[] } = { spreadsheetId: workbook.id, valueRanges: [] };
  if (expectedSheets.length) {
    const query = new URLSearchParams({ valueRenderOption: "FORMATTED_VALUE" });
    for (const sheet of expectedSheets) {
      const matched = liveSheets.find(
        (live) => live.sheetId === sheet.id || live.title.toLowerCase() === sheet.title.toLowerCase(),
      );
      const title = matched?.title || sheet.title;
      query.append("ranges", `'${title.replaceAll("'", "''")}'!${sheet.range}`);
    }
    values = await googleGet<{ spreadsheetId: string; valueRanges?: ValueRange[] }>(
      `spreadsheets/${workbook.id}/values:batchGet?${query}`,
      token,
    );
  }

  const observed = new Map(liveSheets.map((properties) => [properties.sheetId, properties]));
  const issues: WorkbookIssue[] = [];
  if (workbook.sheets?.length) {
    for (const expected of expectedSheets) {
      const actual = observed.get(expected.id);
      if (!actual) issues.push({ severity: "ERROR", code: "SHEET_MISSING", sheetId: expected.id, sheetName: expected.title, message: `Missing sheet: ${expected.title}` });
      else if (actual.title !== expected.title) issues.push({ severity: "ERROR", code: "SHEET_RENAMED", sheetId: expected.id, sheetName: actual.title, message: `${expected.title} was renamed to ${actual.title}` });
    }
    for (const actual of observed.values()) {
      if (!expectedSheets.some((expected) => expected.id === actual.sheetId)) issues.push({ severity: "INFO", code: "SHEET_ADDED", sheetId: actual.sheetId, sheetName: actual.title, message: `New sheet detected: ${actual.title}` });
    }
  }
  expectedSheets.forEach((expected, index) => {
    if (!expected.requiredColumnCount) return;
    const cols = headerColumnCount(values.valueRanges?.[index]?.values);
    if (cols < expected.requiredColumnCount) {
      issues.push({
        severity: "WARNING",
        code: "COLUMNS_MISSING",
        sheetId: expected.id,
        sheetName: expected.title,
        message: `${expected.title} has ${cols} header columns; ${expected.requiredColumnCount} columns unlock automatic focus/cues/intent defaults (Notes & Video URLs still import cleanly).`,
        details: { observedColumnCount: cols, expectedColumnCount: expected.requiredColumnCount },
      });
    }
  });

  const snapshot = {
    spreadsheetId: metadata.spreadsheetId,
    title: metadata.properties?.title || workbook.title,
    timezone: metadata.properties?.timeZone || null,
    sheets: liveSheets,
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
