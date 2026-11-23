Verdict: SHIP

# Review: PR #1653 — identity-rp: one sign-in callback-error map that says LAX Account (CSW-112 kit)

Reviewed head `258186c7` against `origin/main` `1edf444b`. It merges cleanly. This review did not change the PR branch.
Plan: `phase-4-fix-plan.md` 5.1, PR 1 ("the shared callback-error map, saying 'LAX Account'").

## Summary

This is a kit-only PR. It adds `@auction/identity-rp/sign-in-callback-error`, with:
- `signInCallbackErrorReference`, which turns a callback `reason` into a known reference or `"unknown"`;
- `signInCallbackErrorMessage`, the one sentence for each reference;
- `SIGN_IN_CALLBACK_FALLBACK_MESSAGE`.

It reproduces the reason set that Shop (`callback-error-message.ts`) and lax.art (`art-callback-error.ts`) use today, and
rewords it to the audit's fix:
- "LAX Account isn’t responding right now. Try again in a moment." replaces "LAX Identity is temporarily unavailable";
- no "session";
- no "Please";
- curly apostrophes.

Nothing consumes it yet, so there is no visible change. That matches the plan's kit-first order.

## Findings

1. **Note, not blocking: the plan names `packages/auth`, but the map lives in `packages/identity-rp`.** This is the better
   home. Shop, lax.art, Bid web and Account already depend on `@auction/identity-rp`, and it is the relying-party side
   that reads the callback `reason`. `packages/auth` is the issuer. `ci:identity-boundary` passes. Record the deviation
   in the plan when the adoption PRs land.
2. **Should follow: CSW-112 stays open until the products adopt the map.** The five wordings the audit lists are all
   still live. The follow-up PRs should:
   - move Shop's `callback-error-message.ts` and lax.art's `art-callback-error.ts` onto the map and delete them (they
     are near-duplicates today);
   - point Bid's `hosted-login-error-panel.tsx:45`, Account's `sign-in-notice.vm.ts:46` and hosted
     `browser/messages.ts:14` at the same sentences.

   This PR should not be recorded as closing CSW-112.
3. **Nit: `access_denied` reads "You cancelled sign-in, or access wasn’t granted."** That is fine. The other sentences end
   in "Try again." and this one does not, which is right, since a cancel is not a failure.
4. **Good:** `Object.hasOwn` with a string-only guard means a crafted `reason` never echoes onto the page, and
   prototype names (`toString`, `constructor`) and repeated query values come back as `"unknown"`. The tests cover these,
   and also the copy rules over every message (no "LAX Identity", "session", "token", "Please" or straight
   apostrophes).

## Owner rules

One LAX identity: OK, it says "LAX Account". Copy is consistent with `error-copy.ts`'s "Try again in a moment.". There is
no UI, so screenshots are not applicable. There is no font, colour or logo change.

## Commands run (at `258186c7`)

- `vitest run --maxWorkers=2` in `packages/identity-rp`: 10 files, 68 tests pass.
- `tsc --noEmit`: clean. `pnpm build`: `dist/sign-in-callback-error.{js,d.ts}` emitted, matching the new `exports`
  entry.
- `biome check` on the changed files: clean.
- `lint:deps`, `lint:client-copy`, `lint:brand-name`, `lint:test-mocks`, `verify-identity-boundary.mjs`: pass.
- CI on `258186c7`: 35 pass and 3 skipped. None fail.
