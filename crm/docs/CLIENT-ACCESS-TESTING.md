# Athlete access testing

Root / is the entry chooser. /admin opens the existing staff workspace; /client is the standalone athlete entrance. Use separate browser profiles or an incognito window if you want both sessions open at once (same origin = one session cookie). Real athlete accounts cannot switch to trainer preview.

Registration sends a one-use 30-minute email link, then creates a CLIENT login after the verified address holder chooses a password. Existing unlinked, unique matching profiles are linked without changing their records. New accounts are LEAD, not paid or assigned to a program. Payment remains optional and is not triggered by registration. Password reset is client-only and revokes existing sessions.

Required environment: APP_URL or NEXTAUTH_URL must point to the correct public environment, and existing Resend or SMTP configuration must deliver mail. Organization slug is trainer-jon (the seed's organization). Do not use production data for signup testing. Demo credential prefill is allowed on staging or with explicit DEMO_LOGIN_ENABLED=true; never enable on a live app with real client information. Existing demo credentials must be rotated before public launch.

## Acceptance checklist

- Open /, visit /admin, verify existing trainer dashboard and top-right switch, return to landing.
- Open /client in a fresh browser; verify no demo credentials or trainer preview. Register using a test email. Verify inbox delivery and destination host; follow link, choose password, sign in.
- Confirm duplicate, expired, reused links and malformed passwords are rejected. Verify a trainer email cannot sign in on the athlete entrance or reset via it.
- Test existing unlinked athlete profile and new account. Verify no payment or program assignment is created automatically; check the new lead appears in trainer workspace.
- Test logout, wrong password, reset email, reset link, old session invalidation. Attempt direct trainer URLs/API calls as CLIENT. Verify onboarding, workout, check-ins, billing and daily logs still work.
- Review mobile and desktop. Do not merge until CI and staging acceptance pass.
