Verdict: SHIP

# Review of PR #1583: CRM keeps "Refund status" and "Refunded so far" current on Bid and Shop deals

Reviewed head `bbf4293b` against `main` (`f391b695`). I did not change the PR branch.

## Checks run on the PR head

| Check | Result |
|---|---|
| `tsc -p apps/worker/tsconfig.json --noEmit` | pass |
| `biome check` (apps/worker) | pass |
| `vitest run --maxWorkers=2` (apps/worker) | 2115 passed, 688 skipped. 1 file failed: `src/finance/accounting/bid-refunds-books.integration.test.ts` (`Invalid URL`, because no database URL is set). It fails the same way on `main`, and the PR does not touch it. |

## Against the decided rules

- **The stage moves only on a full refund.** Partial refunds add a Note. Shop already worked this way (#1567/#1573). Bid now does too: `crm-event-mappers.ts:461-479` sends a partial `payment.refunded` to a `deal_note` keyed `payment-refund:<event id>`, and only a full refund calls `deal_stage`. Before this PR, every Bid refund moved the stage.
- **Cumulative totals from LAX, not deltas.** Bid uses `sum(payment_refund.amount_pence)`, which counts negative `refund_reversal` rows (`crm-readers.ts:214`), against `round(payment.amount*100)::int` (`crm-readers.ts:206`). Shop uses the order's succeeded refunds. The event's own amount is never used for the fields.
- **Several partials that add up to the total.** The last event sees refunded ≥ total, so it moves the stage and writes `Fully refunded`. Covered by tests for both Bid and Shop.
- **Out-of-order events.** The `deal_refund_state` ledger row stores the event that last wrote the fields. An older event returns `refund_state_superseded` and writes no fields, but its stage change or note still applies (`crm-deal-sync-handler.ts:405-412`, `crm-sync-service.ts:292-300`). A newer event can lower the total only after a reversal in LAX, which is intended.
- **Idempotent under retries and concurrency.** Values are absolute, so a replay writes the same thing. Writes run under a pending claim. A second delivery gets a retryable `deal_refund_state_in_flight` wait, and can take the claim over after 10 minutes. This is the same pattern as pending notes.
- **Reversal and erasure match existing Deal handling.** Held deals are skipped. Erased deal links, and subjects that asked for deletion or were erased, go through `guardSubjectForDeal`. `user.identity_deleted` tombstones the `deal_refund_state` rows, and finds them through deal links too, so merged subjects are covered (`crm-subject-lifecycle-handler.ts`). `keepErased` on settle stops an in-flight write from un-erasing a row. `listErasedWithRealZohoLinks` excludes `__none__`, so the new rows are never treated as Zoho records.
- **Integer pence inside, pounds at the Zoho boundary.** `penceToCrmCurrency` does `pence / 100` and only at the request (`crm-deal-sync-handler.ts:100`). The ledger keeps pence.
- **Configurable field names, validated at start-up.** `zohoApiName` checks the regex and falls back to the default when the value is empty. A `superRefine` check requires the two names to differ. The defaults mean the current test environment needs no new variables. No workflow, Terraform or canary allowlist file changed, so the 4-event canary list (user.registered, user.email_verified, user.profile_updated, bid.first_for_user) is untouched.
- **dry_run, canary and live.** In dry_run the projector skips before `syncEvent`, and a new test asserts this for both refund event types. The fields are written only when the refund event type is allowlisted, and the existing allowlist rule already requires `ZOHO_CRM_DEAL_STAGE_PAYMENT_REFUNDED`.
- **Docs.** `docs/integrations/zoho.md`, under "Deal refund fields", lists both fields to create in the sandbox: label, type, exact picklist values, default API name and the variable that sets each.
- **Tests.** New tests cover picklist and currency mapping, partial, partials adding up to full, full, replay, an older event handled late, configured names, the claim wait and takeover, release of the claim on a refusal, Bid reversal down to `None`, held deals, erasure, and the env defaults and validation.

## Findings

None of these block the merge.

1. **The optimistic claim relies on the worker's clock.** Should fix as a follow-up. `apps/worker/src/integrations/crm/handlers/crm-deal-sync-handler.ts:431`
   Taking over a settled row requires `updated_at < row.updatedAt + 1ms`. But `updated_at` is written from each worker's own `new Date()` (by `claimLink` and `upsertLink`), not by the database. Failure case: delivery B reads the row, then delivery C (a newer event) claims, writes Zoho and settles from a host whose clock is behind by more than that round-trip. C's settle can then leave `updated_at` older than B's read, so B's claim succeeds with a stale `applied`, and B writes its older totals over C's.
   Fix: add the applied `eventId` to the claim's `WHERE` (compare-and-set on the payload or on a version column), or have the database set `updated_at = now()`.
   It needs clock skew across worker replicas, so it is unlikely, and the next refund event corrects it.
2. **A delivery whose claim was taken over still settles unconditionally.** Nit. `crm-deal-sync-handler.ts:472`, `:476`, `:484`
   A delivery that held a stale claim (over 10 minutes) and was taken over still calls `settle(...)` with no condition. This can overwrite the newer delivery's `applied` with an older event id or a stale value, and its late Zoho write can land after the newer one.
   This matches how pending notes behave and only applies after the grace period. Making settle conditional on still holding the claim (`claimEventId === state.eventId`) would close it.
3. **"Refunded so far" can be more than the total.** Nit. `crm-deal-sync-handler.ts:458-466`
   A staff full refund after earlier partial card refunds records the full `payment.amount` again (`refund-execution.ts`), so the sum goes above the payment total. The status is still correct (`Fully refunded`). Consider showing `min(refunded, total)`, or document it as "what LAX recorded".
4. **The refund fields are a second `updateById` after the stage update.** Design nit. `crm-sync-service.ts:292-300`
   On a full refund, the stage and the fields could go in one Deal update. That halves the Zoho calls and removes the window where the stage says refunded but the fields are stale. If the fields are missing in Zoho, the delivery fails after the stage has already moved. The docs cover this ("add the fields before enabling"), and a replay repeats both steps safely.
5. **Small SOLID/DRY cleanups.** Nit.
   - The default names appear twice: `CRM_DEAL_REFUND_FIELD_DEFAULTS` (`crm-field-constants.ts`) and the literals in `env.ts:302-304`. `env.ts` could import the constant.
   - `applyRefundState` (about 100 lines) plus its ledger helpers would fit in a small `CrmDealRefundFieldsHandler` rather than growing `CrmDealSyncHandler` further.
6. **Already present before this PR, for context.** Ordering by `event.id` assumes events commit in id order. The projector cursor (`last_processed_event_id`) assumes this too. Bid refunds lock the payment row before publishing, so ids are monotonic per payment. The Shop refund webhook takes no order lock, so two concurrent refunds on the same order could in theory commit out of id order. That would affect the projector as a whole, not just this PR.
