# BP5: onboarding progress on the kit stepper, screenshots

Real pages, before (`origin/main`) and after (this branch), captured with
`node scripts/real-page-shots.mjs --compare origin/main` against a local stack seeded with
`db:seed:local`, with `KYC_ONBOARDING_ENABLED` and `FULL_BUYER_ONBOARDING_ENABLED` on and the
`lax-bid-web` OIDC client registered. Fixture data only. Files are named
`<before|after>-<screen>-<width>-<theme>.png`, at 1440 and 375, light and dark. The Next dev-tools
indicator and the query devtools button are hidden; the cookie banner is left as the page shows it.

| Screen | What it shows |
| --- | --- |
| `org-type` | Organisation onboarding, step 1 (a draft with no step done). |
| `org-details` | Step 2 (type done; the draft has details, documents and payouts done too, so the stepper shows ticks). |
| `org-documents` | Step 3, same draft. |
| `org-connect` | Step 4 ("Payouts"), same draft. |
| `org-identity` | Step 5 ("Identity check"), same draft. |
| `org-steps-sheet` | The phone step list, open (375 only; the trigger does not exist from 1024). |
| `identity-lot-title` | `/onboarding/identity?source=post_verify&lot=<id>` with a long featured lot title (a fixture title on the seeded lot "Harbour Light"); the chip truncates and carries the full title as a tooltip. The buyer's identity check is "More information needed". |
| `identity-verify` | `/onboarding/identity/verify`, "Step 2 of 2" with the kit step line. |

Fixture set-up: two draft organisations "Marlowe & Finch Gallery" owned by the seeded buyer
(`b5b50000-0000-4000-8000-000000000001`, nothing done; `...0002`, type, details, documents and
payouts done), a long title on one seeded lot, and the seeded buyer's identity check set to
"needs more information". The sheet capture step (`org-steps-sheet`) is in `scripts/real-page-shots.mjs`.

Retaken after the dark-mode track fix (review round 4): the org-* and `identity-verify` shots (both
sides) were captured again on a fresh local seed with the same fixtures. `identity-lot-title` is
unchanged from the first capture; the stepper bar does not appear on it.

## Differences before to after

- **Progress track, dark:** the unfilled part of the bar is now drawn in `bg-lax-line` (it was
  `bg-lax-sunken`, almost the dark page colour), so it reads as a track right of the fill at 1440
  and 375. The bar is `h-1` with `mt-2`. Light mode shows the same pale grey track as before.

- **Organisation steps, 1440:** the pill chips become the numbered kit stepper (ticks, connecting
  lines). No progress bar is drawn beside it (the numbered stepper already shows the position). The
  page below is unchanged.
- **Organisation steps, 375:** unchanged apart from the step line sitting about 16px closer to
  "Finish later" (the old bar variant carried its own bottom margin; the kit step line does not).
  The bar and the list button stay.
- **Phone step list:** the numbered kit stepper replaces the pill list, and the sidebar below it keeps its
  separator line (`mt-4 border-t pt-4`). The "Steps" title now sits inside the sheet padding; before it
  sat at the sheet edge. The sheet opens taller; the shot is the viewport, so more of the sidebar shows.
- **`identity-verify`:** the progress bar moves to the kit step line; content sits about 4px lower
  because of the kit line height. Same words.
- **`identity-lot-title`:** byte-identical at all four sizes (only a tooltip was added).
- Header, form, sidebar and footer are otherwise identical. Set-password and sign-in are not changed.
