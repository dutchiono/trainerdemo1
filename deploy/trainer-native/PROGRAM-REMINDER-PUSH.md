# Trainer program reminders

The existing athlete Today view drives reminders. There is no separate
schedule database or alert builder. Pending workouts use today's assigned
slots, including moves and completion; pending habits use today's projected
items and most recent log. The existing weekly check-in is only due Sunday.
Optional habits and check-ins are excluded when optional data is disabled.
A paused client, inactive login, or preview profile cannot receive pushes.
Each opted-in installation gets at most one generic alert per local day,
during 18:00–20:59 local time, opening Today. Today itself uses the coach
workspace's existing calendar date, as it already does in the dashboard.

## Keep delivery off until the complete release is approved

- The additive migration creates one device table only. Apply first on an
  isolated restored fixture and verify catalog/rollback compatibility.
- Keep `TRAINER_REMINDER_PUSH_ENABLED` unset/0 until the application and the
  operational pieces below are verified. The setting gates enrollment and the
  runner. Unsubscribe remains functional while paused.
- Use the Web Push library's supported VAPID key-generation command on the
  host, with a private-only output and a DeLoCo account-management contact for
  `TRAINER_PUSH_SUBJECT` (mailto). Save keys in the approved secret store;
  do not pass them in command arguments or job output. Generate an independent
  `TRAINER_PUSH_RUNNER_TOKEN` from 32+ random bytes, base64url-encoded. Set
  `TRAINER_PUSH_PUBLIC_KEY`, `TRAINER_PUSH_PRIVATE_KEY`, contact and runner
  token on the existing service only. Only the public key reaches browsers.
- This built Next route ships inside the normal native runtime archive. Before
  enabling delivery, explicitly deny `/api/internal/reminder-push` (including
  trailing slash/normalization variants) at every public reverse proxy.
  Verify externally denied and inspect the existing service's true loopback
  binding; do not expose or assume a port. Only local service traffic with the
  independent `Authorization: Bearer …` credential may dispatch.
- The reviewed `trainer-program-reminders.service` and `.timer` templates
  run every 10 minutes as the existing site user. Install the accompanying
  `trainer-program-reminder-tick.py` as root-owned
  `/usr/local/libexec/trainer-program-reminder-tick.py`. Set only
  `TRAINER_PUSH_LOOPBACK_PORT` in root-owned
  `/etc/trainer-program-reminders/loopback.env` after validating the binding.
  Provision the same runner token as the app in the separate root-only
  `runner-token` file in that directory; systemd loads it as a credential.
  The helper talks directly to loopback, never follows redirects, and prints
  validated aggregate counts only. Verify the unit/timer before installing
  and keep them out of standard app rollout until explicitly approved.
- In a disposable database, run '`node --import tsx scripts/reminder-push-db-fixture.mts`'
  with the canonical trainer_walk URL and an empty generated schema;
  every transport call is in-memory. Do not point it at production or staging.
- Verify subscriptions, disable, no fresh send on the same local day, actual
  device receipt with the installed iPhone PWA and Android Chrome using
  separately approved test accounts. The scheduler never sends missed-day
  alerts. Permanent provider 404/410 cleans the device row; a timeout isn't
  retried after claiming the day, because it may have already been delivered.

For rollback, disable the timer and flag first. Move to the prior compatible
release without dropping the private device table. A replacement VAPID key
may require clients to re-enable on their installation, not new accounts.
