# Athlete access testing

The shared sign-in is /login; the authenticated account's role controls access. The old /client/login bookmark redirects to shared sign-in. /client and /admin are entry routes, not alternate credential systems. Use separate browser profiles if simultaneous trainer and athlete sessions are needed (same origin = one session cookie). Real athlete accounts cannot switch to trainer preview.

Public registration uses /client/register and sends a one-use 30-minute email verification link. The applicant selects their own password and accepts terms. No trainer code is required in open mode. Only a new, unassigned CLIENT/LEAD account can be created. Existing accounts and unlinked client records are never claimed by matching email. Owner/admin can activate verified athletes and assign coach/programs independently; activation does not grant optional data consent or trigger payment. Password recovery uses the configured branded transactional email and revokes old sessions.

Required environment: APP_URL or NEXTAUTH_URL must match the canonical HTTPS origin. Resend or SMTP must be configured with an approved sender. Never expose production credentials or enable demo prefill on the public app. CI uses synthetic accounts, disposable PostgreSQL and a local mail sink, not live athlete data.

## Acceptance checklist

- Sign in through /login as an owner/admin and as an athlete; verify role-specific navigation and blocked trainer routes from the athlete role.
- Register in a disposable fixture via the public flow; verify branded CTA and same-token text fallback, expiry, reuse, duplicate email, resend limits and no implicit linkage, payment or consent.
- Confirm new lead appears in Clients and can be activated by the authorized owner/admin. Assign a coach and any one or more of the three pillars. Confirm the athlete sees their own plan, not another client's.
- Test logout, invalid passwords, recovery and old session revocation.
- Test onboarding single submission and deliberate edits, workouts, check-ins and daily logs through the real UI. Consent-gated optional logging must remain off until the athlete opts in.
- Test narrow phone, tablet and desktop. Installed PWA launch/update and actual OS push receipt are separate physical-device acceptance checks.
- Passing CI or merging a PR does not prove production is updated. Confirm exact live release and retained rollback.
