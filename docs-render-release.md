# Restaurant Recipe App: Render release gates

The Render staging proxy serves only health, the owner account continuity check, and its bundled assets. Keep signup, dashboard, invoice submission, and recipe generation closed. Never use the QA project in place of existing accounts. The photo/PDF provider is not needed to check authentication.

## Usage guard (not enabled in staging)

Invoice OCR and recipe generation on Render, plus the candidate Firebase recipe-improvement callable, require Firebase authentication, explicit UID enrollment, and a successful atomic quota reservation. Counts are shared by all three paths and across instances, scoped to UTC month, and count attempts before calling the provider. A provider failure does not refund a reservation; retrying might already have incurred cost. The guard fails closed if configuration, store access, or conflict resolution fails. Provider retries are disabled and outputs have bounded tokens. The count limit is not a dollar cap.

Before activation:
- Provision the dedicated named Firestore database `recipe-quota` after cost approval. Restrict the service identity to that database via database-scoped IAM, and verify that it cannot reach the app's default database. Deny direct client access. Keep the private key server-only; do not use an Owner or Editor key. Prefer a keyless identity when the hosting setup supports one.
- Set `RECIPE_LEDGER_PROJECT`, `RECIPE_LEDGER_DATABASE=recipe-quota`, and the dedicated service account JSON as the service-level Render secret file `recipe-quota.json`. Verify Firestore preconditions against this isolated ledger; do not test by writing into the kitchen database.
- Configure `RECIPE_PAID_ALLOWED_UIDS`, `RECIPE_PAID_PER_USER_MONTH`, and `RECIPE_PAID_TOTAL_MONTH` against the pilot usage plan. Use a dedicated provider workspace/key with an independently verified spend limit; do not copy the Vercel provider key. Leave `RECIPE_PAID_ENABLED` unset until verification passes.
- The existing live Firebase callable and Vercel APIs still use old code. Coordinate replacing or restricting them at cutover. The candidate Firebase callable uses the same database and limits as Render; verify both hosts use identical enrollment and quota policy before enabling. Activate neither in isolation while old paid endpoints remain available without equivalent controls.
- Verify existing owner sign-in, kitchen read access on the intended hostname with authorization, and mobile/desktop UI. If testing production writes, use an explicitly approved workflow and a synthetic tenant or fixture. Confirm rollback destination before announcing or changing any public link.

## Emulator regression

Run `npm --prefix functions run build`. Start the official Firestore emulator JAR on loopback with `--host 127.0.0.1 --port 18081 --project_id demo-rr-quota --rules firestore.quota.rules`, then run `FIRESTORE_EMULATOR_HOST=127.0.0.1:18081 node --test tests/paid-quota-emulator.test.mjs`. Use no real credentials. This verifies the shared counters, last-slot concurrency, default database isolation, and denied client access. It does not verify cloud IAM or a provider's billing controls. The Firebase CLI version used during testing ignored the multiple-database emulator config, so passing the deny-all rules directly to the emulator is required for this test.


## Locked Render identity check

The staging build can run a bounded, one-time startup check with a unique `RR_QUOTA_SMOKE_ID` matching `rr-[a-z0-9]{6,32}`. It requires the known Render service ID and the exact quota-only account in its secret file, and rejects any live provider key or enabled paid flag. It tests a random nonexistent path in the default database, requiring a permission denial before it attempts two competing synthetic reservations in a separate smoke collection of the named quota database. The logs report a sanitized pass/fail marker only. Remove or blank the flag after successful verification; never copy a provider key into this staging check.

## Legacy paid endpoint cutover

- Render starts locked. Keep `RECIPE_PAID_ENABLED=0`, no provider key, and no `RECIPE_PILOT_GATE` during hosting checks. For a paid pilot, the locked Render gate can permit only the two paid POST paths on the known Render service. The handlers still verify Firebase identity, require explicit enrollment, and reserve against the same named quota ledger. No public dashboard or signup is opened by that flag.
- The Vercel bridge is a separate candidate built atop the original Vercel UI. Its two paid routes authenticate, enforce input byte limits, and forward once to the fixed Render origin, preserving rate-limit responses and recipe streaming. Never copy the Render database credential to Vercel. The bridge has no direct provider fallback.
- Leave Vercel production and the existing Firebase callable unchanged until a capped provider credential and explicit pilot UID are configured and the limited Render pilot passes. Confirm owner-approved timing for the new limits and communicate any resulting access change before affecting live users. Only then deploy the replacement callable and the Vercel bridge in the same release window.
- Check reachable older Vercel deployment URLs as well as the production alias; protect or retire old deployments before treating enforcement as complete. Do not revoke any old provider credential until its ownership and other consumers are verified. Never roll back to an unrestricted paid endpoint: if rollback is needed, retain existing account and data access and fail paid requests closed.
