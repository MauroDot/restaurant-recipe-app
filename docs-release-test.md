# Restaurant Recipe release checks

No deployment is required for the unit and Firebase Emulator checks:

```text
npm ci
node --test tests/recipe-costing.test.mjs
firebase emulators:exec --config firebase.test.json --project demo-restaurant-recipe --only auth,firestore "node --test tests/invoice-inventory-emulator.test.mjs"
npm run lint
npm run build
cd functions
npm ci
npm run build
```

The emulator requires Java and uses a dedicated demo project. The Firebase test
uses fictional identities and enforces a loopback host. Do not point it at a
hosted Firebase project. Build the Next.js app against placeholder demo config
for local verification rather than copying hosted secrets.

## Hosted checks before production

1. Verify the Vercel project's current production deployment and linked Git
   branch; verify the Firebase project and current versions of the Functions
   separately. Record rollback targets for the website and Functions.
2. Use a private Vercel preview wired to a separate Firebase test project.
   Verify sign-in and a recipe save, then an invoice with a synthetic PDF or
   image. Confirm the parsed fields and stored inventory/cost history. Retry
   adding the same saved invoice lines and verify no duplicate. Import a
   discounted or mismatched line only after it has been reconciled. Verify
   expired sessions and check account separation.
3. Test a supported small file and verify the 3 MiB app cap before making any
   claims about hosted OCR. Do not upload valid invoices or customer data.
   Run narrowly scoped paid provider calls only after confirming isolation and
   spend. No billing, historical data, Firestore Rules, or storage settings
   changes are part of this release.
4. If those pass, deploy only the changed `improveRecipe` Cloud Function and
   the tested Vercel release. Verify both and do the post-deploy smoke test.
   Keep the studio listing/Devlog separate.

Stock retry protection applies to imports from one newly saved invoice. It
does not detect that someone uploaded the same original invoice as a different
record. Old unitless cost history is not silently converted, and unknown
package sizes are not guessed.

## Responsive regression

The phone layout keeps every workspace tab reachable, switches dense tables
to labeled cards, and keeps the desktop tables. Tested at 320, 390, 430,
768, and 1440 CSS pixels with Chromium using a fictional signed-in browser
fixture and mocked Firebase and provider responses. Covered public auth and
help pages, all six workspace tabs, inventory editing, the rating dialog,
and keyboard invoice selection, review, confirmation and stock import.
The browser check did not use a physical iPhone or Android phone. Before
public release, smoke-test invoice file selection and review on real phones.
