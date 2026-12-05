#!/usr/bin/env node

const secret = process.env.SYNC_CRON_SECRET;
if (!secret) throw new Error("SYNC_CRON_SECRET is not configured");

const response = await fetch("http://127.0.0.1:3015/api/data-sync/auto-check", {
  method: "POST",
  headers: { authorization: `Bearer ${secret}` },
});

if (!response.ok) {
  throw new Error(`Spreadsheet auto-check failed (${response.status}): ${await response.text()}`);
}
