# Restaurant Recipe App: Render release gates

The Render staging proxy serves only health, the owner account continuity check, and its bundled assets. Keep signup, dashboard, invoice submission, and recipe generation closed. Never use the QA project in place of existing accounts. The photo/PDF provider is not needed to check authentication.

## Usage guard (not enabled in staging)

The Next invoice OCR and recipe generation routes require verified Firebase authentication, explicit UID enrollment, and a successful atomic quota reservation. Counts are shared by both routes and across instances, scoped to UTC month, and count attempts before calling the provider. A provider failure does not refund a reservation; retrying might already have incurred cost. The guard fails closed if configuration, store access, or conflict resolution fails. Provider retries are disabled and outputs have bounded tokens. The count limit is not a dollar cap.

Before activation:
- Provision the dedicated named Firestore database `recipe-quota` after cost approval. Restrict the service identity to that database via database-scoped IAM, and verify that it cannot reach the app's default database. Deny direct client access. Keep the private key server-only; do not use an Owner or Editor key. Prefer a keyless identity when the hosting setup supports one.
- Set `RECIPE_LEDGER_PROJECT`, `RECIPE_LEDGER_DATABASE=recipe-quota`, and the scoped credentials in Render secret storage. Verify Firestore preconditions against this isolated ledger; do not test by writing into the kitchen database.
- Configure `RECIPE_PAID_ALLOWED_UIDS`, `RECIPE_PAID_PER_USER_MONTH`, and `RECIPE_PAID_TOTAL_MONTH` against the pilot usage plan. Use a dedicated provider workspace/key with an independently verified spend limit; do not copy the Vercel provider key. Leave `RECIPE_PAID_ENABLED` unset until verification passes.
- The separate Firebase callable `improveRecipe` is outside Render and is not covered by the Next route guard. Apply equivalent server-side limits on that path or keep it out of the release and retire/restrict the old endpoint in a coordinated rollout.
- Verify existing owner sign-in, kitchen read access on the intended hostname with authorization, and mobile/desktop UI. If testing production writes, use an explicitly approved workflow and a synthetic tenant or fixture. Confirm rollback destination before announcing or changing any public link.
