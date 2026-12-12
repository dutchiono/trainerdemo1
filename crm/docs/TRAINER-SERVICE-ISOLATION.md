# Trainer runtime isolation and cutover

Do not execute during a release. The two legacy runtime names are `jontrainer-crm` (production, loopback 3015) and `jontrainer-staging` (staging, loopback 3016), both in the **miono** PM2 daemon. Keep nginx pointed at those same ports. The new locked users are `site-trainer` and `site-trainer-stage`, with distinct groups, releases, credentials and state. Trials listen on 13015/13016 and must never be proxied publicly.

## 1. Verify/freeze before starting

- Wait until all legal production and consent staging/prod runs are terminal. Record exact GitHub runs, release SHAs from both old `current` symlinks, and the current signed-out status of `/` and `/login`. Confirm the correct canonical host (production `delocotraining.miono.live`, staging `delocotraining-staging.miono.live`).
- Install a permanent fail-closed guard in the **root-owned host** `/srv/miono/bin/deploy-jontrainer`, under approval, after its inner `trainer-build.lock` is acquired and **before** archive extraction, `db push`, or PM2. Preserve a root-owned executable backup of the original wrapper. With this guard tested, create a root-owned 0644 sentinel for the one environment being migrated under the 0755 directory `/etc/trainer-isolated/ci-frozen`; set or clear it only while holding the same existing host lock. Freeze merges/PR updates for the relevant environment. Do not mark deploy successful while it is frozen.

  ```bash
  if [[ -f "/etc/trainer-isolated/ci-frozen/$app" ]]; then
    echo "Trainer $app deploy frozen for systemd cutover; runtime unchanged" >&2
    exit 78
  fi
  ```

- A push to `main` is production; a same-repo PR to `main` is staging. The shared staging Actions group can cancel older staging runs. Stay frozen until the adapter in step 5 is ready, or roll back runtime and roll out from the ordinary pipeline.

## 2. Install files, snapshot each exact release, trial on staging first

Use root, source files in `crm/deploy/systemd`. Don’t open, echo or paste either env file, or run the database CLI.

```sh
install -D -o root -g root -m 0755 trainer-run /usr/local/libexec/trainer-run
install -o root -g root -m 0644 trainer-portal@.service trainer-trial@.service /etc/systemd/system/
systemctl daemon-reload
# Verify port 13016 is free; use the confirmed staging release SHA:
./trainer-snapshot staging <STAGING_SHA>
systemctl start trainer-trial@site-trainer-stage
systemctl show -p User -p MainPID -p ActiveState trainer-trial@site-trainer-stage
# Verify process identity for the MainPID without asking for command line or environment:
ps -o user=,group=,pid= -p <MAINPID>
curl -sS --noproxy '*' -o /dev/null -w '%{http_code}\n' -H 'Host: delocotraining-staging.miono.live' -H 'X-Forwarded-Proto: https' http://127.0.0.1:13016/
curl -sS --noproxy '*' -o /dev/null -w '%{http_code}\n' -H 'Host: delocotraining-staging.miono.live' -H 'X-Forwarded-Proto: https' http://127.0.0.1:13016/login
```

Require HTTP 200 on both routes and the same site identity as the existing staging app, a loopback-only listener, and expected service UID. No authenticated login, POST, mail send, worker, backup, migration or data query in the trial. Unauthenticated GET tests process, credential-file access and public rendering only, not database permissions or full application acceptance. Both trial and final use the untouched corresponding database configuration delivered via systemd credentials. The source files are copied without printing and root owns both copies; application release files are not writeable by the service UID. If anything fails, stop the trial only. Old services remain serving.

## 3. Cut over staging, then production only after separate approval

`./trainer-cutover staging <STAGING_SHA>` requires both an active trial and CI-freeze sentinel. It stops only the targeted old process, starts systemd on the original port and checks local login and both public URLs. On failure it stops the new service and restarts the old PM2 entry. Independently confirm the other environment continues serving. Repeat step 2 with `production`, account `site-trainer`, trial port 13015 and production host, then `./trainer-cutover production <PRODUCTION_SHA>`. Expect a **brief restart**, not zero downtime. Leave the old exact app, config, and PM2 entry stopped and intact until rollback window and adapter acceptance. Do not change the DB, nginx, or credentials during runtime cutover.

## 4. Hand rollback

If service activation fails after the scripted probe or at a later review, under the existing deploy lock and with CI still frozen:

```sh
# Production example. Substitute site-trainer-stage and jontrainer-staging for staging.
systemctl disable --now trainer-portal@site-trainer
systemctl stop trainer-trial@site-trainer
runuser -u miono -- env HOME=/home/miono PM2_HOME=/home/miono/.pm2 /usr/local/bin/pm2 restart jontrainer-crm
```

Recheck HTTP on the original loopback and public URLs before unfreezing legacy CI. The other environment is not restarted. No database rollback is needed by these instructions; a subsequent schema deployment is outside this scope.

## 5. Restore deployment continuity before closing the migration

Current CI uploads to the legacy miono path, installs dependencies, pushes schema, builds, starts PM2 and advances the *legacy* current symlink. It cannot update the new units and must not be allowed to attempt it for cut-over targets. Keep both deploys blocked until the adapter is tested on staging.

- Split CI deployment credentials by environment; production SSH access may run only the production adapter and staging only staging. Keep activation as a root-owned fixed-target handler; grant no broad sudo, no arbitrary paths or units, and no user-controlled shell execution as root. Build an exact, verified commit without root privileges (isolated build user/workspace; no access to other sites or production secrets from staging). Never execute app build scripts or dependency hooks as root.
- Prefer a validated artifact prepared with placeholder DB and approved nonsecret build-time settings. The root activator verifies artifact digest/SHA/source, extracts only bounded regular files/dirs and safe in-tree links, checks all release paths, installs root-owned immutable code, creates the known cache link, then atomically swaps only its instance's `current` symlink and restarts only its systemd unit. Restore prior link/service on failed **local or public** health check. Retain current plus known-good previous releases and test a second deploy and rollback in staging. A CI run should be successful only if the canonical host serves the new release. Consider a release-ID endpoint beside real DB readiness rather than checking UI text.
- Do not port automatic `prisma db push`. Version, rehearse and separately approve schema changes after an isolated backup restore test. This runtime migration does not need a schema change.
- Before reboot, enable confirmed systemd instance, remove that exact stopped PM2 entry and save PM2 state (not the shared daemon), then re-verify both canonical endpoints. Confirm fresh logs go to journald with a retention/alert owner. Once transition rollback no longer needs old files or credentials, remove old per-app storage under explicit approval and retire miono access to Trainer secrets. Do not report complete secret isolation while legacy miono copies still exist.
