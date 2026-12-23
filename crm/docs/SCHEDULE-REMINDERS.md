# Athlete reminders

The existing app sends program reminders from real coaching records, not a separate notification builder. The athlete's **You → Notifications** setting enables or disables reminders per device with explicit consent. Inactive athletes cannot enable reminders, but can disable an existing subscription. Staff preview is read-only and does not subscribe an athlete's device.

## What is sent

- Daily program reminders use existing eligible, unfinished workouts, nutrition/habits (subject to optional-data consent) and weekly check-ins. Completed items are skipped. Daily digest scheduling uses the configured local reminder window.
- Coaching appointment reminders use the existing appointment schedule and revalidate cancellation, timing and eligibility before dispatch. No private coaching detail is included on the lock screen. Notification taps open the secured Today page.
- The Today agenda shows existing upcoming appointments; never create a duplicate appointment or reminder-making workflow.

## What coaches can verify

Authorized owner/admin users can inspect reminder attempts in Insights and the client's program reminders card. Provider accepted/sent is not a confirmed device receipt. Opened means a recorded tap. Completed afterward means the relevant coaching record was completed later, not proven causality. A private coach delivery test from Test accounts is kept out of athlete analytics. The athlete's local notification test checks device display only.

## Acceptance

CI uses disposable data and simulated push/browser permission, verifies role and consent checks, opt-out, schedule lifecycle, deduplication, and analytics. Physical Android Chrome and iPhone/iPad Home Screen install, foreground/relaunch update, and real server-to-device delivery still require actual-device confirmation. The app fetches the network on document navigation; an already open view may remain on its old build until navigation or relaunch. On iOS, web push requires a supported Home Screen web app. No reinstall is required for normal code updates.
