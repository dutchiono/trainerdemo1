# Independent Trainer OWNER recovery

The athlete password link never resets an OWNER. Use this operator-only procedure only after authorization for the exact workspace, database and existing active OWNER. It is not a public route or email flow. No account can be created, enabled, or promoted by the script.

1. Use the approved checkout on the trusted operator host. Provide the existing loopback PostgreSQL DSN through protected operator configuration, not chat, terminal arguments, repository, or an unreviewed environment file. The DSN isn't written to output.
2. Independently obtain the intended organization ID, existing OWNER ID, and the approved database identity pin: lowercase SHA-256 of the authenticated PostgreSQL role UTF-8, one NUL separator, then database name UTF-8. Do not derive a fresh trust pin from the target the reset command happens to connect to; use independently confirmed catalog or secured operator records.
3. Route a new random password of at least 20 characters and at most 72 UTF-8 bytes from a private password manager through a protected stdin pipe that emits one newline-terminated password record (no debug trace or terminal recording). Invoke:
   `node --import tsx scripts/recover-owner-password.ts APPROVED_ORG_ID APPROVED_OWNER_ID APPROVED_DB_PIN`
   Never pass the password as an argument, put it in the repository, or reuse a demo password.
4. Verify the independently retained owner can sign in at the trainer portal using the new password. Prior sessions and old password fail; sign-in again is deliberate. Confirm other accounts are unchanged. The audit stores the target and operator method, not the password or a fake app actor.

The command binds authenticated database role/name and exact active OWNER + organization, rejects unchanged passwords, and rotates the hash and session version atomically. A private synthetic browser/DB test verifies wrong pin, wrong org, athlete reset isolation, older sessions, and new login; this does not assert a real independent owner has completed a recovery. Never run this command as a deployment side effect.
