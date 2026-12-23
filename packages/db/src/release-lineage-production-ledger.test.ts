import { describe, expect, it } from "vitest";
import { readJournalMigrations } from "./migrate-runner.js";
import {
  APPROVED_RELEASE_ROWS,
  PRODUCTION_LEDGER_CORRECTIONS,
  RELEASE_LINEAGE_BASELINE,
  correctionTransition,
  requiredObjectKey,
} from "./release-lineage-mapping.js";
import { planReleaseLineageNormalisation } from "./release-lineage-normalisation.js";
import { PRODUCTION_LEDGER_2026_11_30 } from "./testing/production-ledger-2026-11-30.js";

/** Production's real ledger against main's real journal: no database needed. */

const journal = readJournalMigrations();
const ledger = PRODUCTION_LEDGER_2026_11_30.map(([createdAt, hash], index) => ({
  id: index + 1,
  createdAt,
  hash,
}));
const recordObjects = PRODUCTION_LEDGER_CORRECTIONS.flatMap((c) =>
  c.kind === "record" ? c.requiredObjects.map(requiredObjectKey) : [],
);

describe("production ledger of 30 Nov 2026", () => {
  it("holds 134 rows, the 125 up to the baseline and the nine approved release rows", () => {
    expect(ledger).toHaveLength(134);
    expect(ledger.filter((row) => row.createdAt <= RELEASE_LINEAGE_BASELINE.when)).toHaveLength(
      125,
    );
    expect(
      ledger.slice(-APPROVED_RELEASE_ROWS.length).map((row) => [row.createdAt, row.hash]),
    ).toEqual(APPROVED_RELEASE_ROWS.map((row) => [row.releaseWhen, row.sha256]));
  });

  it("is where each correction says it is, and each correction ends on main's journal", () => {
    const journalByStamp = new Map(journal.map((m) => [m.folderMillis, m.hash]));
    const ledgerByStamp = new Map(ledger.map((row) => [row.createdAt, row.hash]));
    for (const correction of PRODUCTION_LEDGER_CORRECTIONS) {
      const t = correctionTransition(correction);
      expect(journalByStamp.get(t.newCreatedAt), correction.tag).toBe(t.newHash);
      if (t.originalCreatedAt === null) {
        expect(ledgerByStamp.has(t.newCreatedAt), correction.tag).toBe(false);
      } else {
        expect(ledgerByStamp.get(t.originalCreatedAt), correction.tag).toBe(t.originalHash);
      }
    }
  });

  it("plans exactly four corrections and the nine release rows against main's journal", () => {
    const plan = planReleaseLineageNormalisation({
      ledger,
      archive: [],
      appliedCorrections: [],
      existingObjects: new Set(recordObjects),
      journal,
    });
    expect(plan).toMatchObject({ status: "normalise" });
    if (plan.status !== "normalise") return;
    expect(plan.corrections.map((c) => [c.correction.kind, c.correction.tag])).toEqual([
      ["record", "0055_buyer_agent_unique_and_placed_via_check"],
      ["restamp", "0069_kyc_veriff"],
      ["record", "0077_saved_search"],
      ["rehash", "0098_onsite_event_platform"],
    ]);
    expect(plan.rows).toHaveLength(9);
  });

  it("refuses the ledger when a correction's objects are missing", () => {
    expect(() =>
      planReleaseLineageNormalisation({
        ledger,
        archive: [],
        appliedCorrections: [],
        existingObjects: new Set(),
        journal,
      }),
    ).toThrow(
      /0055_buyer_agent_unique_and_placed_via_check has no ledger row and its objects are missing/,
    );
  });
});
