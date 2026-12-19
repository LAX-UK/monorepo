# AC1: lax account on the kit, screenshots

Screens changed by this PR, at 1440 and 375, light and dark. They use fixture data only
(a made-up viewer, `ada@example.com`, and dummy Stripe config); no real personal data. Files are
named `<screen>-<width>-<theme>.png`. 1440 shots are full page; 375 shots are the phone viewport.

## Payout account card (`PayoutAccountCard`)

| Screen | State |
| --- | --- |
| `payout-not-available-*` | Not available yet (Stripe not configured, no button) |
| `payout-not-set-up-*` | Not set up, "Set up payouts" |
| `payout-action-needed-*` | Action needed, "Continue setup" |
| `payout-action-needed-paused-*` | Action needed, payouts paused (Stripe disabled reason) |
| `payout-ready-*` | Ready / connected, "Manage bank details" |

Not captured: the inline "couldn't open payout setup" notice and Stripe's embedded onboarding
form. Both need a live call to Stripe, which fixtures cannot stand in for.

## Selling no-access state

- `selling-no-access-*`: Payouts page for a person with no seller role (`AccessDeniedState`).

## Account menu sheet

- `account-menu-sheet-open-375-light.png`, `account-menu-sheet-open-375-dark.png`: the sheet open
  at 375 (the overlay now uses the drawer's default).

## Files
- `account-menu-sheet-open-375-dark.png`
- `account-menu-sheet-open-375-light.png`
- `payout-action-needed-1440-dark.png`
- `payout-action-needed-1440-light.png`
- `payout-action-needed-375-dark.png`
- `payout-action-needed-375-light.png`
- `payout-action-needed-paused-1440-dark.png`
- `payout-action-needed-paused-1440-light.png`
- `payout-action-needed-paused-375-dark.png`
- `payout-action-needed-paused-375-light.png`
- `payout-not-available-1440-dark.png`
- `payout-not-available-1440-light.png`
- `payout-not-available-375-dark.png`
- `payout-not-available-375-light.png`
- `payout-not-set-up-1440-dark.png`
- `payout-not-set-up-1440-light.png`
- `payout-not-set-up-375-dark.png`
- `payout-not-set-up-375-light.png`
- `payout-ready-1440-dark.png`
- `payout-ready-1440-light.png`
- `payout-ready-375-dark.png`
- `payout-ready-375-light.png`
- `selling-no-access-1440-dark.png`
- `selling-no-access-1440-light.png`
- `selling-no-access-375-dark.png`
- `selling-no-access-375-light.png`
