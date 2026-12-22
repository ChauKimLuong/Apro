# Staging release verification

The workflow validates the approved tag, Prisma tree, Dockerfiles and lockfiles before rollback. A changed runtime contract needs review and an updated approved pair. Never repoint an existing release tag.

Each attempt archives metrics-<run>-<attempt> with the status of upstream jobs. Use the final Actions conclusion for acceptance. A stopped runner may leave no artifact. A push also archives staging-<run>-<attempt> with both image digests, checks and elapsed seconds. Check the SHA and health evidence before tagging a release candidate.

Run python3 -B .github/scripts/test_ops.py to test synthetic cases. smoke.py reads the public login, one JavaScript bundle and the anonymous session endpoint. tls_check.py verifies the certificate and warns at 21 days, critical at 7. A failed upstream job emits an Actions annotation. The optional Windows operator task runs watch.py to display local alerts for certificate, workflow and restore problems. It requires an active signed-in user. No mail delivery is assumed.

Only on an authorized Windows workstation, install verify_drive.py and isolated_restore.py alongside a private connection.json containing target, identity and port. Set APRO_KEY_DIR and APRO_KEY_NAME in the task wrapper. The directory must contain age/age.exe. The SSH endpoint supplies only the verified encrypted copy and metadata. Use Linux Docker Desktop with the pinned PostgreSQL image. Never put private files or results in this repository. Review results/latest.json after each run.
