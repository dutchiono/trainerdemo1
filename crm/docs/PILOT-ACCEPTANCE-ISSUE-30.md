# Issue 30 — DeLoCo Training pilot acceptance

Tracking: https://github.com/dutchiono/miono-control/issues/30

## Evidence and decision

Pilot base: `70686a0a55249e86d71ca51680cdcda30b359bbe` (dot/trainer-pilot-activation). The stacked readiness PR #21 has head `119ac64b4673bbdd1bac3b9d37da1c6388e57f1d`, base PR #19. Neither head has a returned push, PR or manual-dispatch run at the time of review. Do not treat prior branch tests as exact-head evidence.

| Successful historical run | Actual head | Coverage |
|---|---|---|
| [Walkthrough](https://github.com/dutchiono/trainerdemo1/actions/runs/49061285155) | 3d6242d36ddabf73598a4b20f116f0377b165487 | Disposable PostgreSQL, browser walkthrough, build, recovery |
| [Mobile emulation](https://github.com/dutchiono/trainerdemo1/actions/runs/49062984557) | 7d4e4c7c37dfd3d00be40260e54e24eb1c94b0e1 | Chromium and WebKit, ephemeral TLS, install ingredients, offline, Help |
| [Calendar races](https://github.com/dutchiono/trainerdemo1/actions/runs/49063994454) | 08c79d099b4e7a3c9f2f54124cb9dd285022291a | Disposable database, queued HTTP races, authorized override |

The existing pilot-only workflow runs on PRs targeting dot/trainer-pilot-activation and uses synthetic fixtures on a disposable GitHub runner. This PR targets that branch only to invoke the safe workflow, without touching main. The current main workflow validates pull requests without deploying; production requires a runtime-changing main push. Keep this PR on pilot to run the disposable coach/athlete workflow.

## Coverage gaps to close before pilot acceptance

The existing synthetic walkthrough checks registration/invite consumption, owner activation via UI, API program creation/revision/assignment, appointment creation/rescheduling/cancellation via UI, athlete reminders, workout logging and coach visibility, cross-athlete denial, and opt-in/revocation via the athlete privacy screen. The [expanded test run](https://github.com/dutchiono/trainerdemo1/actions/runs/49067604838) on `f3047d46ec0a7444d6bb3e56458f489737143693` also covers finishing and restarting Help for both roles in Chromium with a Pixel 7 browser profile. It does not establish UI program creation, coach invitation UI, password reset, or physical device behavior. Prior separate tests are supporting evidence only.

## Device checklist (all unchecked until observed)

Use an approved, isolated HTTPS pilot with disposable database, synthetic accounts only, no real mail/Stripe/push, no production enrollment. Record exact commit, URL, device/OS/browser version, timestamp, pass/fail and redacted screenshots. Do not record invitation/reset secrets, passwords or athlete data. Never use production as the test environment.

Repeat independently on physical Android Chrome and iPhone Safari, in browser and installed standalone mode:

- [ ] Owner issues synthetic invite; athlete registers/signs in; owner activates without checkout; uninvited athlete denied.
- [ ] Owner builds, publishes and assigns four-week program via UI; another athlete cannot view it.
- [ ] Coach creates, reschedules and cancels appointment via UI; athlete sees correct timezone, reminder appears and clears.
- [ ] Athlete logs workout, reloads, coach sees persisted result; another athlete cannot read or write assignment.
- [ ] Athlete signs out/in and completes reset with locally captured test-only reset link; replay rejected.
- [ ] Athlete toggles optional data on/off via privacy screen; opted-out writes blocked, existing history retained.
- [ ] Help opens, can finish and restart on each role; no inaccessible controls or horizontal scrolling at narrow width.
- [ ] Add to Home Screen (Chrome install / Safari Share); icon/name DeLoCo Training, standalone relaunch, session/logout, update and offline/reconnect behavior. No sensitive offline pages or false saved confirmation.
- [ ] Confirm no external notification request/delivery and no invoice/subscription/default checkout.

## Handoff

No actual physical devices or approved HTTPS pilot were accessible in this review. Physical acceptance remains BLOCKED. GitHub runner emulation is not device certification. Stripe, custom domain and paid checkout remain deferred. Keep issue 30 open until all gates are recorded. No deployment or merge authorized.
