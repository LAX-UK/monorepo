import {
  type RegistryBackfillPlan,
  type RegistryBackfillRow,
  planRegistryBackfill,
} from "@auction/artwork-register-contracts";
import type { ICodeRegistryStore } from "@auction/persistence/interfaces";

export type RegistryBackfillSummary = {
  apply: boolean;
  /** What the plan adds (dry run) or added (apply), by registry. */
  added: { artists: number; collections: number; makers: number };
  /** Codes left out, for staff to look at: legacy (non-conforming) codes and clashes. */
  problems: RegistryBackfillPlan["problems"];
};

/**
 * The registry backfill (design 10.2, PR 3b): LAX's artist and collection registries filled from
 * the codes already issued in the register, by the contracts' `planRegistryBackfill`. The dry run
 * (default) reports what it would add and every non-conforming code; `--apply` adds them, append
 * only. Idempotent: a second apply adds nothing.
 */
export async function backfillCodeRegistry(deps: {
  rows: () => Promise<RegistryBackfillRow[]>;
  store: Pick<ICodeRegistryStore, "read" | "add">;
  apply: boolean;
  now?: () => Date;
}): Promise<RegistryBackfillSummary> {
  const plan = planRegistryBackfill(await deps.rows(), await deps.store.read());
  const planned = {
    artists: plan.add.artists.length,
    collections: plan.add.collections.length,
    makers: plan.add.makers.length,
  };
  if (!deps.apply) return { apply: false, added: planned, problems: plan.problems };
  const added = await deps.store.add(plan.add, "backfill", (deps.now ?? (() => new Date()))());
  return { apply: true, added, problems: plan.problems };
}

/** The problems as CSV, one line per code left out. */
export function registryProblemsCsv(problems: RegistryBackfillPlan["problems"]): string {
  const cell = (value: string) => `"${value.replaceAll('"', '""')}"`;
  return [
    "stock_code,problem,detail",
    ...problems.map((p) => [p.stockCode, p.problem, p.detail].map(cell).join(",")),
  ].join("\n");
}
