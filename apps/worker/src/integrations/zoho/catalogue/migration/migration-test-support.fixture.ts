import type {
  IZohoCatalogueMigrationReport,
  IZohoCutoverLock,
  ZohoCatalogueJournalEntry,
  ZohoCatalogueMigrationOutcome,
  ZohoCatalogueMigrationRunRow,
  ZohoCatalogueMigrationStep,
} from "@auction/persistence/interfaces";
import { revertRestoreCompleted } from "./catalogue-revert-service.js";
import type { CutoverGuardStep } from "./cutover-guard.js";
import type { MigrationLaxRunFacts, MigrationSoldSku } from "./migration-ports.js";

/** The catalogue migration's report kept in memory, for tests only. */
export class InMemoryMigrationReport implements IZohoCatalogueMigrationReport {
  readonly runs = new Map<string, ZohoCatalogueMigrationRunRow>();
  readonly outcomes: ZohoCatalogueMigrationOutcome[] = [];

  async startRun(input: Parameters<IZohoCatalogueMigrationReport["startRun"]>[0]) {
    this.runs.set(input.runId, { ...input, status: "running", finishedAt: null, summary: {} });
  }

  async finishRun(...[runId, end]: Parameters<IZohoCatalogueMigrationReport["finishRun"]>) {
    const run = this.runs.get(runId);
    if (run) this.runs.set(runId, { ...run, ...end });
  }

  async record(
    ...[runId, step, outcomes, recordedAt]: Parameters<IZohoCatalogueMigrationReport["record"]>
  ) {
    for (const outcome of outcomes) {
      const at = this.outcomes.findIndex((o) => o.runId === runId && o.subject === outcome.subject);
      const row = { ...outcome, runId, step, recordedAt };
      if (at >= 0) this.outcomes[at] = row;
      else this.outcomes.push(row);
    }
  }

  async outcomesOf(runId: string) {
    return this.outcomes.filter((o) => o.runId === runId);
  }

  async outcomesOfStep(step: ZohoCatalogueMigrationOutcome["step"]) {
    return this.outcomes.filter((o) => o.step === step);
  }

  async latestRun(step: ZohoCatalogueMigrationOutcome["step"], options: { ran?: boolean } = {}) {
    return (
      [...this.runs.values()]
        .filter((r) => r.step === step && (!options.ran || r.status !== "refused"))
        .at(-1) ?? null
    );
  }

  readonly journal: ZohoCatalogueJournalEntry[] = [];

  async journalPlanned(
    ...[entries, plannedAt]: Parameters<IZohoCatalogueMigrationReport["journalPlanned"]>
  ) {
    for (const entry of entries) {
      const at = this.journal.findIndex(
        (j) =>
          j.runId === entry.runId &&
          j.laxArtworkId === entry.laxArtworkId &&
          j.targetKind === entry.targetKind &&
          j.field === entry.field,
      );
      const row = { ...entry, state: "planned" as const, error: null, plannedAt, settledAt: null };
      if (at >= 0) this.journal[at] = row;
      else this.journal.push(row);
    }
  }

  async journalSettled(
    ...[write, result, settledAt]: Parameters<IZohoCatalogueMigrationReport["journalSettled"]>
  ) {
    for (const [i, j] of this.journal.entries()) {
      if (
        j.runId === write.runId &&
        j.laxArtworkId === write.laxArtworkId &&
        j.targetKind === write.targetKind
      ) {
        this.journal[i] = {
          ...j,
          state: result.state,
          error: result.error ?? null,
          settledAt,
          targetRef: result.targetRef ?? j.targetRef,
        };
      }
    }
  }

  async journalOfCurrentCycle() {
    const wrote = new Set(this.journal.map((j) => j.runId));
    const lastApply = Math.max(
      Number.NEGATIVE_INFINITY,
      ...[...this.runs.values()]
        .filter((r) => r.step === "migrate_apply" && wrote.has(r.runId))
        .map((r) => r.startedAt.getTime()),
    );
    const reverts = [...this.runs.values()].filter(
      (r) => revertRestoreCompleted(r) && r.startedAt.getTime() < lastApply,
    );
    const after = Math.max(Number.NEGATIVE_INFINITY, ...reverts.map((r) => r.startedAt.getTime()));
    return this.journal.filter((j) => {
      const run = this.runs.get(j.runId);
      return run?.step === "migrate_apply" && run.startedAt.getTime() > after;
    });
  }

  async abandonRunning(steps: readonly ZohoCatalogueMigrationStep[], finishedAt: Date) {
    const ids: string[] = [];
    for (const [id, run] of this.runs) {
      if (run.status === "running" && steps.includes(run.step)) {
        this.runs.set(id, { ...run, status: "failed", finishedAt });
        ids.push(id);
      }
    }
    return ids;
  }
}

/** The cut-over lock in memory, for tests: one holder at a time, like the advisory lock. */
export class InMemoryCutoverLock implements IZohoCutoverLock {
  held = false;
  async tryWithLock<T>(fn: () => Promise<T>) {
    if (this.held) return { acquired: false as const };
    this.held = true;
    try {
      return { acquired: true as const, value: await fn() };
    } finally {
      this.held = false;
    }
  }
}

/**
 * The running system as the guard sees it, for tests: the shadow (the apply may write) or the
 * group mirror live (the revert may write). `refusal` overrides both.
 */
export function runningSystem(initial: "shadow" | "live" = "shadow") {
  const state: { mode: "shadow" | "live"; refusal: string | null } = {
    mode: initial,
    refusal: null,
  };
  const guard = async (step: CutoverGuardStep) => {
    if (state.refusal) return state.refusal;
    if (step === "migrate_apply" && state.mode !== "shadow") return "group mirror not in shadow";
    if (step === "revert_apply" && state.mode !== "live") return "group mirror not live";
    return null;
  };
  return { state, guard };
}

/** A LAX run as the LAX reader returns it, for tests: a numbered A2 cotton main run by default. */
export function laxRunFacts(overrides: Partial<MigrationLaxRunFacts> = {}): MigrationLaxRunFacts {
  return {
    artworkId: "00000000-0000-4000-8000-000000000001",
    title: "Harbour at dusk",
    role: "main",
    mainArtworkId: null,
    original: { zohoProductId: "5000000001", stockCode: "LAX-ORI-MP-GAC-26-0037" },
    originalRegisterId: "reg-original-1",
    registerZohoId: null,
    mainRunsOnOriginal: 1,
    size: "A2",
    paper: "COT",
    frames: ["UNF", "FRB"],
    basePricePence: 45_000,
    priceFloorPence: 30_000,
    proofs: { AP: 2, PP: null, HC: null, BAT: null },
    edition: {
      type: "numbered",
      plan: {
        totalEditionQuantity: 24,
        collectorAllocation: 10,
        artistAllocation: 10,
        laxAllocation: 4,
      },
    },
    limits: { firstSaleAt: null, highestNumber: 0, allocated: { COL: 0, ART: 0, LAX: 0 } },
    actuals: { collector: 0, artist: 0, lax: 0, heldForCollector: 0 },
    medium: "Giclée print",
    dimensions: "59.4 x 42 cm",
    year: 2026,
    ...overrides,
  };
}

/** A LAX reader over a fixed list of runs, for tests. */
export function laxReaderOf(
  runs: MigrationLaxRunFacts[],
  sold: Record<string, MigrationSoldSku[]> = {},
) {
  return {
    runs: async () => runs,
    soldSkus: async (artworkId: string) => sold[artworkId] ?? [],
  };
}
