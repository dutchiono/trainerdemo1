# Issue 30 — DeLoCo Training pilot acceptance

Tracking: https://github.com/dutchiono/miono-control/issues/30

## Evidence and decision

Pilot base: `70686a0a55249e86d71ca51680cdcda30b359bbe` (dot/trainer-pilot-activation). The stacked readiness PR #21 has head `119ac64b4673bbdd1bac3b9d37da1c6388e57f1d`, base PR #19. Neither head has a returned push, PR or manual-dispatch run at the time of review. Do not treat prior branch tests as exact-head evidence.

| Successful historical run | Actual head | Coverage |
|---|---|---|
| [Walkthrough](https://github.com/dutchiono/trainerdemo1/actions/runs/49061285155) | 3d6242d36ddabf73598a4b20f116f0377b165487 | Disposable PostgreSQL, browser walkthrough, build, recovery |
| [Mobile emulation](https://github.com/dutchiono/trainerdemo1/actions/runs/49062984557) | 7d4e4c7c37dfd3d00be40260e54e24eb1c94b0e1 | Chromium and WebKit, ephemeral TLS, install ingredients, offline, Help |
| [Calendar races](https://github.com/dutchiono/trainerdemo1/actions/runs/49063994454) | 08c79d099b4e7a3c9f2f54124cb9dd285022291a | Disposable database, queued HTTP races, authorized override |

The existing pilot-only workflow runs on PRs targeting dot/trainer-pilot-activation and uses synthetic fixtures on a disposable GitHub runner. This PR targets that branch only to invoke the safe workflow, without touching main. GitHub validation is not a deployment. Keep checklist changes on pilot to run the disposable coach/athlete workflow.

## Coverage gaps to close before pilot acceptance

The existing synthetic walkthrough checks registration/invite consumption, owner activation via UI, API program creation/revision/assignment, appointment creation/rescheduling/cancellation via UI, athlete reminders, workout logging and coach visibility, cross-athlete denial, and opt-in/revocation via the athlete privacy screen. The [expanded test run](https://github.com/dutchiono/trainerdemo1/actions/runs/49067604838) on `f3047d46ec0a7444d6bb3e56458f489737143693` also covers finishing and restarting Help for both roles in Chromium with a Pixel 7 browser profile. It does not establish UI program creation, coach invitation UI, athlete inbox delivery or physical device behavior. The [synthetic recovery/login test from #42](https://github.com/dutchiono/trainerdemo1/actions/runs/49143489835/job/151173605765) verifies operator-only OWNER recovery, not a real owner's password or athlete mail delivery. Prior separate tests are supporting evidence only.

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
- [ ] Complete the [Home Screen install and isolation checks](#home-screen-install-and-isolation-checks) below.
- [ ] Confirm no external notification request/delivery and no invoice/subscription/default checkout.

## Home Screen install and isolation checks

**Setup gate:** Use an operator-approved HTTPS URL with a freshly isolated synthetic database and fixture owner/athlete accounts. The [hosted synthetic walkthrough](../scripts/synthetic-pilot-walkthrough.mts) seeds a loopback-only disposable database; its URL and credentials are not phone-accessible. The operator must prepare equivalent isolated fixtures on the approved phone-test origin before handing it off. Do not use the production URL or a staging database with existing athletes, shared credentials, or mail/payment integrations. Record the exact HTTPS origin, deployed build ID or SHA, device/OS/browser version, role, install mode, and result. Mark `blocked` with the missing prerequisite instead of reusing a live account.

1. **Android Chrome:** In regular Chrome on the approved test origin, use [More → Add to Home screen → Install](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid). If the launcher only creates a browser shortcut, record that separately; it does not pass standalone install. **iPhone Safari:** Use [Share → Add to Home Screen → Open as Web App](https://support.apple.com/guide/iphone/iphea86e5236/26/ios/26) (enable the option when shown). The installed name is currently **JMDeLo** (full manifest name **JMDeLoCoaching**); the acceptance record uses the app's actual manifest, not the marketing label.
2. **Fresh launch and role boundaries:** Close the browser and tap the icon. Confirm there is no ordinary browser address bar. From a signed-out installation, `/open` offers **Athlete access** and **Coach sign-in**. Sign into each synthetic role **inside** the installed app. A preexisting Safari tab need not share its session with the installed iPhone app. After signing in, reopen from the icon and check that the dashboard shows the right role. Sign out before switching roles and verify reinstall/reopen doesn’t expose the last person's dashboard without sign-in. Repeat the same role checks in the browser independently.
3. **Offline/privacy:** While the installed app is online, open a disposable workout and log a deliberately identifiable synthetic value only if needed for the test. Reload after going offline; expect the public **You’re offline** page and no coaching data from a previous user. Try a fresh write offline and verify there is no saved confirmation; reconnect, tap **Try again**, and verify that the value hasn't silently appeared or duplicated. Do not change core device networking beyond the temporary QA step. 
4. **Update:** Only when a second approved build is available at the same test origin, leave the app installed, quit and reopen after that build is activated, and record which build the device loads and whether sessions behave as expected. With one build, mark this check `not run`, not passed. Remove the disposable QA icon and sign out when finished; leave any existing real installation untouched.

| Device | Browser/install | Role | Exact build/time | Result | Redacted evidence or blocker |
| --- | --- | --- | --- | --- | --- |
| Android | Chrome / installed | Coach + athlete |  | Not run |  |
| iPhone | Safari / installed | Coach + athlete |  | Not run |  |

## Handoff

No actual physical device was used by the automated tests. Before physical QA, verify the intended HTTPS pilot is isolated from real data. Physical acceptance remains BLOCKED. GitHub runner emulation is not device certification. Stripe, custom domain and paid checkout remain deferred. Keep issue 30 open until all gates are recorded. No deployment or merge authorized.
