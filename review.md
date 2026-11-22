Verdict: SHIP

# Review of PR #1588: write `Print_Products.Print_Sold` as Zoho's checkbox

Reviewed head `cb6b0c52` against `main` (`f391b695`; it also merges cleanly onto `aece38ae`). I did not change the PR branch.

## Checks run on the PR head

| Check | Result |
|---|---|
| `turbo build --filter=@auction/worker` | pass (28/28 tasks) |
| `biome check .` (apps/worker) | pass |
| `tsc -p tsconfig.json --noEmit` (apps/worker) | pass |
| `vitest run --maxWorkers=2 src/integrations/zoho` (apps/worker) | 619 passed, 19 skipped |
| `vitest run --maxWorkers=2` (apps/worker, full suite, throwaway Postgres 16 on 55432, migrated and granted with `db:migrate` + `db:roles`, `worker_app` URL set) | 2974 passed, 11 skipped, 2 files failed. Neither failure comes from this PR. (1) `drizzle-enquiry-quarantine-purge.repository.integration.test.ts` hit `tuple concurrently updated` in `applyApplicationRoleGrants`, because another suite was granting roles on the same cluster at the same time. It passes when run on its own. (2) `crm-deal-naming-reader.integration.test.ts` fails its fixture insert on `shop_order_line_target_xor`. The file is identical to `main`, so this is a separate fixture bug. |
| Print-group and order-fulfilment reader integration tests as `worker_app` | pass (the column grants are unchanged) |

## Against the requirements

- **Boolean to `Print_Products`, count to the ledger.** `groupSold` (`apps/worker/src/integrations/zoho/fulfilment/plan-order.ts:258`) returns `{ Print_Sold: printsSold(sales) > 0 }`, and `mirrorLedger` writes it to the group (`order-mirror.ts:320`). `ledgerCounts` still writes the integer `Print_Sold` and the `Assigned_To_*` counters to `Edition_Ledgers`. The print-group mirror (`plan-print-group.ts`) never writes `Print_Sold`, so nothing else writes a number to the checkbox.
- **No false diffs in `dry_run` or `live`.** `groupOf` normalises the read with `readCheckboxes(found, GROUP_CHECKBOXES)` (`order-mirror.ts:332`). `planWrite` then compares `String(false)` with `String(false)` through `sameValue` (`plan-order.ts:292`), so a box that already matches is never written. This holds for Zoho's `true`/`false`, for `"true"`/`"false"` text, for `null`, and for a missing field. The order-mirror tests cover each case, and also check that `dry_run` logs `Print_Sold: true` next to the ledger count and plans nothing when Zoho already agrees.
- **A refund back to 0 clears the box.** The ledger pass runs for a main-run line before the `released` early return (`order-mirror.ts:198-205`). A refunded print therefore recounts the run, `printsSold` becomes 0, and `groupSold` writes `false`. The count is for the whole run across all orders, not this order alone, so a refund on one order does not clear a box that another order's sale holds ticked. This is tested.
- **Null-tolerant.** `checkboxValue` (`plan-order.ts:267`) reads null or undefined as unticked. If no group was found, `found && …` passes `null` through, so the existing "dry run before the group is mirrored" path still plans a create.
- **Docs.** In `docs/integrations/zoho.md`, the order-mirror field table (line 373) and the pre-`live` checklist (line 403) now say that `Print_Products.Print_Sold` is a checkbox and `Edition_Ledgers.Print_Sold` is the number.

## Findings

No blocking findings.

Non-blocking:

1. `docs/integrations/zoho.md:403`: one long sentence now covers three checks with two "and check" clauses. Splitting the new `Print_Sold` types into a separate sentence would make the checklist easier to scan. Wording only.
2. `plan-order.ts:267`: `checkboxValue` treats any value other than `true` or `"true"` as unticked (for example `1`). That matches how Zoho's COQL returns booleans, as the PR says. If Zoho ever returned `1`/`0`, the mirror would only rewrite the same value, never clear a ticked box incorrectly. No change needed.
