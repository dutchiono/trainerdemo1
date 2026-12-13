# Staff-approved athlete pilot

This change adds an environment gate and requires no database migration. Set `TRAINER_SIGNUP_MODE=invite-only` in the staging app's runtime configuration and restart that app. Unset mode (the existing default) or `open` preserves public signup. An unknown set value fails closed. Set, verify and preserve the mode on any environment intended to be invite-only; deploying the code alone does not close open signup.

## Issue and use an invitation

1. In a trusted terminal running the matching checkout with the intended app/database environment, run the issuer. Supply only the approved athlete's email on stdin; never use commands that log or record terminal I/O.
   ```sh
   read -r athlete_email
   printf '%s\n' "$athlete_email" | node --import tsx scripts/issue-athlete-pilot-invite.ts
   unset athlete_email
   ```
2. Send the printed one-time code privately to the approved recipient at that email, together with the regular athlete signup page. Do not paste it into shared chat, issues, logs or URLs. The code is valid for 24 hours, works with that email only, and issuing another for the address replaces the previous one. It is not a new mechanism to attach a login to an existing profile.
3. The athlete enters the code and regular signup information, accepts the Terms, and is signed in and taken straight to onboarding. No signup email link or payment is required. Existing accounts continue signing in or resetting passwords; the old verification route cannot create accounts while pilot mode is on.

4. Owners and admins can activate an invite-accepted lead from **Clients → Lead → the athlete → Activate pilot athlete**. Activation changes scheduling/program eligibility only. It does not charge them, mark anything paid, or opt them in to optional data. Existing leads without recorded invite acceptance cannot use this action.

Before production, verify a synthetic athlete's signup and password reset in staging, verify no-code signup and the legacy verification route reject account creation, and ensure staff can securely issue/replace a code without recording it. Keep the same restrictions on the production cutoff. Rolling back to a version without the gate reopens public registration; it is not a safe rollback while relying on invite-only mode.
