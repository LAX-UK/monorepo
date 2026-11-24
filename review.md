# Review: PR #1705, LAX Bid and sign-in end-to-end test plan

Reviewed `docs/design/bid-auth-e2e-test-plan.md` on `docs/bid-auth-e2e-test-plan` against the
cutover plan (`docs/design/bid-production-cutover.md` on `docs/bid-production-cutover`) and the three
audits (`audit.md` on `review-notes-audit-auth-account`, `review-notes-audit-bid-journey` and
`review-notes-audit-payments-staff`). Changes are in commit `6320a583` on the PR branch.

## What was missing

- LAX Account was in scope "only where Bid links to it". There were no flows for its sign-up,
  magic link, passkeys, 2FA set-up, backup codes, signed-in devices, email change, organisations
  card, data download or deletion.
- None of the 27 P0/P1 audit findings had a regression flow. Some were near misses: backup codes
  appeared only as "works once" in I-12, and nothing checked the proxy-maximum leak, the seller
  self-capture or the 2FA policy bypass on first sign-in.
- No KYC-threshold flow, and nothing on the staff 2FA policy switch, read-only staff or finance
  action permissions as a whole.
- Coverage named specs but not tier tags. "Cloud" rows with no spec were not marked manual.
- Exit criteria allowed P1 waivers, a single pass, and did not require the parity file signed.

## What changed

1. **Section 4X, LAX Account:** X-01 to X-11 (sign-up, password, magic link, passkeys off at
   launch, 2FA and backup codes, step-up, devices, email change, organisations and switching, data
   download, deletion). Sign-in-service parts are P0 whatever D1 says.
2. **Section 4R, audit regressions:** one named flow per P0/P1 finding: R-AA1 to R-AA8 (sign-in and
   Account), R-BJ1 to R-BJ11 (Bid journey), R-PS1 to R-PS8 (payments and staff, LAX shop ones
   included). Each has a check on test, the automated test the fix must add, and who runs it. They
   say what must hold, not how to break it. The open-redirect and silent-sign-in checks are
   automated only.
3. **New rows:** B-18 KYC threshold; A-18 staff 2FA policy switch; A-19 read-only staff; A-20
   finance actions. I-22 now covers only the links from Bid.
4. **Automated or manual:** the legend now defines both. Section 6.3 maps every automated row to
   its spec and tier tag, lists 7 new specs with tags, and marks Cloud rows with no spec as manual.
5. **Test data:** a rule to use seeded accounts and run-created data only, with synthetic names and
   no real personal data. Lots L11 to L14 added for the regressions. `staff-compliance@` stays
   unenrolled for R-AA3.
6. **Exit criteria:** every P0 flow passes twice in a row on test (separate runs, fresh data,
   failure resets the count); no open P0/P1, with every R row passing; parity checklist ticked and
   signed. The run log has a run number and forbids secrets.
7. **Time:** about 3 working days (8 hours of P0 per run, twice), up from 2. The note says the
   cutover plan's "1–2 days" should be updated. Q13 (passkeys at launch) added.

## Checks run

- `node scripts/check-brand-name.mjs`, `node scripts/check-legal-names.mjs` and their tests: ok.
- `pnpm lint:client-copy`, `pnpm lint:e2e-tags`: ok.
- `biome check` processes no Markdown. `gitleaks` is not installed here, so I ran a pattern scan
  for keys and tokens instead: none found. No real personal data in the file.

## Left for the owner

- Q1 to Q13 still decide some priorities (D1, D3, Q2, Q5, Q6, Q13).
- R-PS8 needs a business decision, not a code fix.
- The new specs in section 6.3 are proposals. Until they are written those rows are manual.

Verdict: SHIP
