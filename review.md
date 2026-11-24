Verdict: SHIP

# Review of #1659: the base toaster close is 24px, and Alert takes its role from its variant (CSW-66, CSW-80)

Head reviewed: `210c053c` (one commit on top of `origin/main`).

## Plan and audit match

- Plan 4.5, PR 2: "`@auction/ui`: the base toaster close at `size-6` (CSW-66). `Alert` role by variant (CSW-80)." The diff is
  exactly those two changes plus their tests.
- **CSW-66.** The base `Toaster` (`sonner.tsx`) now adds `size-6!` to Sonner's close button. This is the same class the lax
  toaster already uses (`lax/toaster.tsx`). A caller's own `closeButton` classes are kept and merged. The base toaster is
  Bid's public host (`apps/web/src/components/ui/toaster-host.tsx`). The lax toaster passes `size-6!` too, so for Account
  and the Bid workspace the merged class is the same and nothing changes.
- **CSW-80.** `Alert` takes its role from `alertRoleForVariant`: `destructive` → `alert`, everything else (including no
  variant) → `status`, which is what lax `Notice` does. A caller's `role` still wins, because `{...props}` is spread after
  it. All the sites the audit names now render `status`:
  - Account `portfolio-notices.tsx:23`, `alerts-content.tsx:17`, `signed-in-devices-section.tsx:29` (`warning`);
  - lax.art `account/page.tsx:23` (`inverse`), `preview/[token]/page.tsx:47` and `art-enquiry-panel.tsx:31`
    (`warning`).
- The second half of the row's fix, "Account and lax.art move to lax `Notice`", is not in plan PR 2, so this PR is right not
  to do it.

## Owner rules and visible change

- There is no colour, font or layout change to `Alert`. The role is not visible.
- In the toaster, only the close button changes size, from 20px to 24px. The glyph stays 12px, and the colours, position
  (Sonner's corner offset) and toast body stay the same.
- No navy, no new face, no logo change. No dates are involved.

## Every shared `Alert` call site (AST scan of `apps/` and `packages/`, 33 files, 48 elements)

- **Become `status`** (no variant, `default`, `warning`, `success` or `inverse`, with no caller role). This is right
  for all of them. They are static or page-state notices.
  - Bid web:
    - `connect-workspace.tsx:275`
    - `invitation-link-state.tsx:60`
    - `consignment-agreement-panel.tsx:196,238`
    - `kyc-verification-banner.tsx:28`
    - `org-submitted-alert.tsx:28`
    - `sof-compliance-client.tsx:167,176,195,326`
    - `selling/artist/page.tsx:28`
    - `org-type-step-client.tsx:87`
    - `invitations/accept/[token]/page.tsx:37,98`
    - `connect-inline-alert.tsx:16` when it is `polling_timed_out`
  - Account:
    - `sign-in-methods-section.tsx:43`
    - `deletion-scheduled-banner.client.tsx:34`
    - `data-export-panel.tsx:148`
    - `backup-codes-panel.client.tsx:95`
    - `signed-in-devices-section.tsx:29`
    - `alerts-content.tsx:17`
    - `portfolio-notices.tsx:23`
    - `selling-parts.tsx:101`
    - `delete-account-section.tsx:114,130`
  - lax.art:
    - `art-general-enquiry-panel.tsx:55,61`
    - `art-enquiry-panel.tsx:31`
    - `account/page.tsx:23`
    - `preview/[token]/page.tsx:47`
- **Stay `alert`** (`destructive`). This is right: they are failures.
  - Bid:
    - `form-error.tsx:7`
    - `accept-staff-invitation-button.tsx:29`
    - `org-type-step-client.tsx:73`
    - `verify-email/page.tsx:90`
  - Account:
    - `sign-in-methods-section.tsx:53`
    - `data-export-panel.tsx:157`
    - `signed-in-devices-section.tsx:39`
    - `delete-account-section.tsx:31`
- **The caller's role wins, so nothing changes:**
  - `role="alert"` on `consignment-agreement-panel.tsx:219`, `unsold-lot-choice-panel.tsx:126` and both enquiry sheets;
  - `role="note"` on `deletion-scheduled-banner.client.tsx:56` and `complete-account-banner.client.tsx:28`;
  - the dynamic role on `sign-in-method-flash.client.tsx:45`.

Follow-up, outside CSW-80's products and not blocking: two Bid notices still force `role="alert"` on a non-failure
variant: `dashboard-fetch-warning-banner.tsx:11` and `auction-interests-settings-form.tsx:130`. They are page-load warnings,
which is the same pattern CSW-80 describes. Drop the role there, or make them `destructive` if they really are failures.

Also note: the static load-error `destructive` notices are still read out on load. Examples are Account "We can't show your
sign-in methods right now" and "We can't check your data copy right now". That is the deliberate rule here ("only a failure
interrupts"), and it matches lax `Notice`'s `danger` tone, so I don't count it as a defect.

## Screenshots

`shots/1659-toast-{before,after}-{light,dark}-{375,1280}.png` show the base `Toaster` from `main` and from this PR,
bundled into a harness with lax.art's compiled CSS. They show one plain toast and one success toast.

- Measured close button: 20×20 before and 24×24 after, at every width and in both themes. The glyph is 12px in both.
- The button keeps its corner position and contrast in light and dark, with no overlap with the title text.
- At 375px there is no horizontal overflow.
- The harness does not load Next's font files, so the toast text shows the fallback face. That is a harness limit, not
  something this PR changes.

## Accessibility

- 24px meets WCAG 2.5.8 (Target Size, Minimum). It matches the lax toaster, so all toasts in the family now have the same
  close target.
- `role="status"` gives polite, atomic announcements. Notices already in the page on load are no longer announced
  as urgent alerts. Failures still use `role="alert"`.
- The axe run in the new test passes for both roles.

## Tests and checks

- `packages/ui` `vitest --maxWorkers=2`: 866 passed. The new tests cover:
  - the role map;
  - static `warning` → `status`, and `destructive` → `alert`;
  - a caller's role winning;
  - axe;
  - the close button class with and without caller classes.
- `apps/account` full `vitest --maxWorkers=2`: 122 files, 1,082 passed.
- `apps/art` full suite: 869 passed.
- `apps/web`: every folder that renders the shared `Alert`, plus `components/ui`: 83 files, 477 passed.
- No e2e spec queries `role="alert"` for one of the notices that changes. I checked each `getByRole("alert")` and
  `[role="alert"]` in the `e2e/` folders against the call-site list.
- `tsc` is clean for `packages/ui`, `apps/account` and `apps/art`. The `packages/ui` build succeeds (turbo build of
  Account's dependencies).
- Guardrails all pass: biome, ui-guardrails, client-boundary, deps, layers, datetime, client-copy, brand-name, legal-names,
  compositor, test-mocks, bid-public-kit and web-guardrails.

## Code quality

- `alertRoleForVariant` is a small pure function, typed against the cva variants and exported for the test. The
  rule lives in one place, so a new variant defaults to `status` unless someone opts in. That is the safe default.
- The toaster change follows the wrapper's existing "add to the slot, keep the caller's classes" pattern.
- Nit: `alertRoleForVariant` is exported from `alert.tsx` but not from the package index. That is fine while only the
  test uses it. Export it only if Bid's lax `Notice` wants the same mapping.

## Earlier review on this branch

The review in commit `4c1b46fb` was written independently, at the same time, and also says **SHIP**. Its `review-shots/`
folder stays on this branch. We agree on both changes and on the verdict. This review adds:

- the full `Alert` call-site list;
- the measured close-button sizes;
- the two Bid `role="alert"` warning banners as a follow-up.
