# Staff-approved athlete pilot

This change adds an environment gate and requires no database migration. Set `TRAINER_SIGNUP_MODE=invite-only` in the staging app's runtime configuration and restart that app. Missing, empty or invalid configuration requires an invitation. Only explicit `open` enables public signup; use it only when enrollment is intentionally opened. Verify and preserve the mode on release.

## Issue and use an invitation

1. In a trusted terminal running the matching checkout with the intended app/database environment, run the issuer. Supply only the approved athlete's email on stdin; never use commands that log or record terminal I/O.
   ```sh
   read -r athlete_email
   printf '%s\n' "$athlete_email" | node --import tsx scripts/issue-athlete-pilot-invite.ts
   unset athlete_email
   ```
2. Copy the printed invitation link and share it privately only with the approved athlete at the email address invited. The one-time link expires after 24 hours; a new one replaces the old one. The secret is in a browser fragment, is not sent with the page request, and is removed from the address bar after load. Do not paste a live invitation link into shared chat, issues, or logs. This does not attach an account to an existing profile.
3. The athlete opens the link, enters their own email, chooses their own password, and accepts the Terms. They are signed in and taken to onboarding. No code is typed, and no payment is required. Already-issued codes still work under the older-invitation option. Existing accounts continue signing in or resetting passwords.

4. Owners and admins can activate an invite-accepted lead from **Clients → Lead → the athlete → Activate pilot athlete**. Activation changes scheduling/program eligibility only. It does not charge them, mark anything paid, or opt them in to optional data. Existing leads without recorded invite acceptance cannot use this action.

Before production, verify a synthetic athlete's signup and password reset in staging, verify no-code signup and the legacy verification route reject account creation, and ensure staff can securely issue/replace an invitation without recording it. Keep the same restrictions on the production cutoff. Rolling back to a version without the gate reopens public registration; it is not a safe rollback while relying on invite-only mode.

## Browser origin for optional coaching consent

The athlete consent switch sends a same-origin JSON request to the public app. Configure `NEXTAUTH_URL` or `APP_URL` with the exact browser-facing HTTPS origin for the intended environment before authorizing rollout. Reverse proxies may use a different internal host/port, but must preserve the browser's `Origin` and optional `Sec-Fetch-Site` headers. Do not replace them from forwarded host values; aliases should redirect to the configured canonical origin. Configured loopback HTTP is accepted only for the existing disposable browser fixture. Missing canonical configuration must not silently open consent writes.

## Repeatable invitation lifecycle acceptance

The existing private pilot workflow runs the real `issue-athlete-pilot-invite.ts` issuer, app routes and browser against a disposable PostgreSQL database. Its invitation exercise checks replacement, expiration, current Terms before consuming a code, disabling legacy signup verification, and successful one-time browser signup. It checks that denied registration attempts create no user or athlete profile. This test is not evidence of real invitation delivery, production account enrollment, or provider-managed disk encryption.
