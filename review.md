Verdict: SHIP

# Review: PR #1654 — Bid and email say "Two-step verification", and UK spellings (CSW-109, CSW-113)

Reviewed head `c0d3f356` against `origin/main` `1edf444b`. It merges cleanly. This review did not change the PR branch.
Plan: `phase-4-fix-plan.md` 5.1, PR 2.

## Summary

Words only:
- **Bid's `AUTH_ERROR_MESSAGES`:** "two-factor setup" and "two-factor authentication" become "two-step verification".
  "Your two-factor sign-in session expired" becomes "Your sign-in timed out".
- **Email template labels:** "Two-step sign-in …" becomes "Two-step verification …". There are four labels.
- **Bid US spellings (CSW-113):** "canceled" becomes "cancelled", and "primary catalog image" becomes "primary
  catalogue image" (two places in the photos step).

The KYC test that matched the old spelling is updated. New tests pin the words and guard against "two-factor", "2FA" and
"two-step sign-in" coming back.

## Coverage check

- **CSW-109:** across `apps/web/src`, `packages/email/src`, `apps/account/src` and `packages/auth/src`, no user-facing
  "two-factor", "2FA" or "Two-step sign-in" is left. Only route paths, ids and log lines remain, and those are not shown
  to people. Bid, Account, hosted sign-in and email now all say "two-step verification" (83 uses).
- **CSW-113:** "authorized maximum", the audit's third example, was already fixed on main: the label reads "Authorised
  max". The two remaining strings are fixed here. No other user-facing "canceled", "catalog " or "authoriz…" strings
  were found in Bid copy. The `authorizedMax` field names and the `autoComplete="organization"` token are code, not copy.

## Findings

1. **Nit: Bid's organisation team screens say "Two-step on" and "Two-step off"** (`member-row.vm.ts`,
   `two-step-policy-panel.tsx`). This short form is consistent with the term and fits a meta line. Leave it, but record
   it in the copy list as the allowed short form.
2. **Nit: the reworded `two_factor_session_expired` keeps "Please sign in again".** It matches the file's existing tone.
   The plan's apostrophe and "Please" lint (5.1, PR 5) will sweep the file. The same applies to "We could not" in the
   same map.
3. **Note: the email labels are the staff-facing template names** (shown in the mail log and preferences). The bodies of
   the 2FA emails already said "two-step verification", so this makes them consistent.

## Owner rules

The copy is now the same across Bid, Account, hosted sign-in and email, in UK English. There is no visual change, so
screenshots are not applicable (text only, and no layout change). There is no font, colour or logo change.

## Commands run (at `c0d3f356`)

- `apps/web`: `vitest run --maxWorkers=2 src/lib/auth src/components/kyc src/components/dashboard/submission-wizard`:
  42 files, 238 tests pass. `tsc --noEmit`: clean.
- `packages/email`: `vitest run --maxWorkers=2`: 32 files, 261 tests pass. `tsc --noEmit`: clean.
- `biome check` on the 7 changed files: clean.
- `lint:client-copy`, `lint:brand-name`, `lint:test-mocks`, `lint:web-guardrails`, `lint:ui-guardrails`: pass.
- CI on `c0d3f356`: 35 pass and 3 skipped. None fail.
