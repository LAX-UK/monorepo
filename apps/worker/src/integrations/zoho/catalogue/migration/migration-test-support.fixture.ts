import type {
  IZohoCatalogueMigrationReport,
  ZohoCatalogueMigrationOutcome,
  ZohoCatalogueMigrationRunRow,
} from "@auction/persistence/interfaces";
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

  async latestRun(step: ZohoCatalogueMigrationOutcome["step"]) {
    return [...this.runs.values()].filter((r) => r.step === step).at(-1) ?? null;
  }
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
