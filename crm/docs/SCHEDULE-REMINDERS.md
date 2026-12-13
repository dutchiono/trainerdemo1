# Athlete schedule reminders

The in-app reminder is a "Within 24 hours" label on an athlete's existing upcoming appointment row. It is not another copy of that appointment and does not subscribe anyone to anything. The dashboard view is computed from the current calendar records available to the signed-in athlete (or the coach explicitly previewing that athlete). The reminder window is elapsed time, not a wall-clock comparison, and appointment times are labeled in the organization's timezone. Reloading the dashboard after the coach edits or cancels an appointment shows its current state; there is no background refresh or operating-system notification in this version.

## Dashboard integration

The athlete dashboard projects its already athlete-scoped calendar records through `getAthleteUpcomingSchedule` and shows the three earliest appointments above the collapsed goals section. The calendar query excludes past, non-scheduled and blocked records before applying its limit. The agenda link stays visible when no appointments are scheduled.

Run `node --test tests/schedule-reminders.test.mjs` with Node 22.18+.

## Out-of-app delivery is a separate follow-up

No notification worker, preference persistence, push subscription, or email delivery is enabled. Decide which channels to offer before implementing them. Each channel should default off and require explicit athlete opt-in. Keep external content generic (e.g. "You have an upcoming appointment") and link to the protected app. If added, Web Push should request browser permission only after the athlete chooses it; install steps and permission behavior need real Android/iPhone validation before launch.

An external delivery design should use an outbox with a unique key for the event, scheduled start, recipient and channel. A database transaction should mark obsolete pending rows when appointment status, start, or assignment changes. The worker should atomically claim due entries, revalidate the current event/assignment and opt-in just before sending, and skip overdue starts and opted-out users. Test with a recording fake sink and synthetic accounts: repeat runs, retry after a temporary error, schedule change, cancellation, opt-out, and reassignment. Production should use provider-supported idempotency when available; retries across a crash after a provider accepted a send must not be represented as guaranteed exactly-once without it. A message already delivered cannot be taken back when the coach cancels after delivery.
