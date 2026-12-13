# Issue 32 — release safety gates

This PR consolidates the previously separate recovery, schema receipt and service identity fixtures onto current main. It deliberately does not activate deployment. The existing production deploy script is not a safe schema migration path.

| Gate | Accountable owner | Required evidence before pilot |
|---|---|---|
| Encryption scope | Dutch and data owner | Confirm storage/volume encryption, database access controls, backups and logs; coaching text is plaintext at application level. TLS is not at-rest encryption. |
| Off-host backup | Dutch / recovery operator | Approve separate storage account/location, retention, access policy and independently recorded ciphertext SHA-256. Transfer only encrypted archive; verify from destination. |
| Key custody | Dutch / recovery operator | Approve age recipient and offline private-key custody, recovery access and rotation. Never put private keys in CI or on backup source. |
| Recovery | Recovery operator | Restore fetched ciphertext in isolated non-production infrastructure with restricted network and no live credentials; validate schema, integrity and approved aggregate counts; document RPO/RTO and clean up. |
| Schema | Release operator | Freeze writes when necessary; review exact SQL and schema hashes; independently verify signed restore receipt, bind to release/environment/attempt and atomically consume it. No destructive automatic db push. |
| Service identity | Host operator | Distinct no-login Unix users and DB roles for each environment; root-owned releases and env files; verify cross-read/write denied and separate service restart. |
| Pilot authorization | Dutch | Approve exact release, gates and rollout window; no real accounts before approval. |

Rollback: before switching traffic, verify prior healthy artifact and schema compatibility. If candidate fails, atomically switch back and restart only its own service. If schema is incompatible or a migration partially applies, stop writes, preserve evidence, and obtain explicit recovery approval; never automatically overwrite live DB from a backup. Restore to a new isolated DB and validate before any authorized cutover. Keep invite-only enforcement intact during rollback.

CI uses only GitHub-hosted synthetic fixtures. No production credentials, destinations, or deployment steps. Passing these tests is not evidence of actual off-host recovery or actual Trainer process isolation. Existing main deployment must not be invoked for this rehearsal. The fixture tools are not wired into the live release path; integration requires separate review and approval. Do not merge runtime changes alongside this documentation without release approval.

Sources: existing fixture commits 495a4beb2711fd7ef04ffcd8d6d0584a1d723c9a and df39def761b9657a7f0d10bec29d2e0dcefd9ba5. Related control issue: https://github.com/dutchiono/miono-control/issues/32.
