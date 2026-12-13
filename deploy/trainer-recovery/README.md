# Trainer PostgreSQL recovery (manual, encrypted, off-site)

This is a database recovery drill, not a backup service or a production restore script. It covers one Trainer PostgreSQL database, including its Prisma migration ledger if present. It does not include roles, environment files, deployment keys, certificates, media outside PostgreSQL, Google Drive, or any other service. Inventory those dependencies separately. The scripts do not install packages, upload files, set up jobs, or grant permissions. Use Bash, GNU coreutils, native age, and PostgreSQL database/client tools compatible with the source server. Match the production PostgreSQL major for the real drill; never use a pg_dump client older than the server.

## Owner decisions before the first real backup

1. Choose an existing approved **off-host destination** with restricted access and retention. Another approved server or an encrypted removable drive stored elsewhere works; keeping ciphertext only on Miono does not protect against host loss. Agree to the backup frequency, retention and maximum acceptable data loss, plus who can access and delete copies. No subscription or destination is selected by this kit.
2. Generate the **age identity off the production host** using `umask 077; age-keygen -o /approved/private/trainer-recovery.agekey` on the custodian's trusted machine. Record the printed `age1…` public recipient separately. Keep the identity in your established secure custody with an independently recoverable copy; do not send the identity in chat or put it beside the online backups, in Git, or on production. Only the public recipient belongs on production. Verify the public recipient out of band before using it. Lost identity means lost backups.
3. Approve the production read-only backup role and the isolated off-host drill operator. Rehearse with synthetic data first. An actual recovery test uses private customer data and must stay on an approved isolated host with encrypted storage; don't use a shared test machine, public CI, or any production credentials there.

## Produce and hand off one backup

As the authorized operator, create a user-owned private staging directory `0700` outside the docroot. Set the approved connection via `PGHOST`, `PGPORT`, `PGUSER`, and a correctly permissioned `PGPASSFILE` via the usual secret channel; do not put a database URL, password, or key in the shell command or logs. Use a dedicated read-only backup role validated against the app schema. Run:

```sh
./backup.sh VERIFIED_DATABASE_NAME age1PUBLIC_RECIPIENT /private/staging/trainer-YYYYMMDDTHHMMSSZ.pgcustom.age
```

The backup command streams one consistent custom-format dump directly into age, never writing an unencrypted dump to disk. It only commits an encrypted regular file on success and refuses replacement. Account for concurrent load and disk space; compressed encrypted archives still consume space. Record UTC time, verified DB/environment, deployed commit, Postgres major, public recipient identifier, ciphertext SHA-256, destination, and the operator in your **private** recovery record. No table rows or secrets in receipts.

Transfer only the ciphertext over your approved path. Compare its SHA-256 at the destination against the independently recorded source hash. Retain at least the last known-good tested copy until the new copy passes verification. Nothing is transferred automatically.

## Perform one off-host restore drill

Use a fresh unprivileged drill account on a separate isolated host or VM, with encrypted local storage and no production credentials or reachable production database. Treat PostgreSQL dumps as executable database content, and restore only ciphertext whose provenance and checksum you verified. Keep this machine isolated as you would handle any backup containing sensitive records. PostgreSQL runs only inside a fresh private scratch cluster; the drill never points to a live database or TCP listener. Supply the exact name of a disposable test database with a `trainer_restore_` prefix:

```sh
./restore-drill.sh /private/incoming/trainer-YYYYMMDDTHHMMSSZ.pgcustom.age \
  VERIFIED_SOURCE_SHA256 /approved/private/trainer-recovery.agekey \
  trainer_restore_YYYYMMDD /encrypted/private/drills
```

The drill checks the ciphertext checksum, independently authenticates the full age stream, performs an all-or-nothing restore of the whole archive, and asserts the core Trainer relations exist without printing any records. The fresh scratch cluster and its logs are stopped and removed after the drill; this is not secure erasure of disk blocks, hence encrypted work storage. A successful drill validates PostgreSQL readability and schema, not login, uploaded assets, or application workflows. Record pass/fail, timestamp, restore duration, digest and next action. For a release gate, separately smoke-test the isolated app against the compatible database under a named recovery plan; this script cannot restore into production or alter DNS. If cleanup fails, do not reuse that private scratch cluster.

References: [PostgreSQL pg_dump](https://www.postgresql.org/docs/current/app-pgdump.html), [PostgreSQL pg_restore](https://www.postgresql.org/docs/current/app-pgrestore.html), [age manual](https://github.com/FiloSottile/age/blob/main/doc/age.1.ronn).
