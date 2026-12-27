# Bank refunds: Approve after a rate limit, and Withdraw in line

Two follow-ups to two-person approval of bank refunds (Bid admin › Finance › Bank refunds).

- **Approve after a 429.** Before, any 4xx answer switched Approve off for good, so a rate limit
  left the dialog stuck. Now a 429 (and 408) shows "Too many attempts. Wait a minute, then approve
  again." and Approve stays on; a refusal from the record (403, 409, ...) still switches it off.
  Pictures: `*-rate-limited-*`.
- **Withdraw lines up.** The ghost button's side padding pushed its label in from the left edge of
  Approve and the note. Withdraw now uses the kit's text action (`link` variant), which has no side
  padding. Pictures: `*-row-*`.

`before-*` is origin/main, `after-*` this change. Made by `harness/run.mjs`, which bundles the real
`BankRefundsList` and dialogs over sample refunds (only the server actions are replaced), at 1440
and 375, light and dark:

```
CHROMIUM_PATH=<chromium binary> node docs/design/screenshots/bank-refund-followups/harness/run.mjs --prefix after
```
