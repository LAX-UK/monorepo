import { describe, expect, it } from "vitest";
import {
  APPROVED_RELEASE_HEAD,
  APPROVED_RELEASE_ROWS,
  PRODUCTION_LEDGER_CORRECTIONS,
  RELEASE_LINEAGE_BASELINE,
  type RequiredObject,
  correctionTransition,
} from "./release-lineage-mapping.js";
import type {
  AppliedCorrectionRow,
  ArchivedReleaseRow,
  CorrectionToApply,
  JournalMigration,
  LedgerRow,
  ReleaseRowToArchive,
} from "./release-lineage-normalisation.js";
import {
  type NormalisationMode,
  type ReleaseLineageLedger,
  type ReleaseLineageUnitOfWork,
  normaliseReleaseLineage,
} from "./release-lineage-normaliser.js";

const baseline: LedgerRow = { id: 1, createdAt: RELEASE_LINEAGE_BASELINE.when, hash: "m0127" };
const transitions = PRODUCTION_LEDGER_CORRECTIONS.map((correction) => ({
  correction,
  ...correctionTransition(correction),
}));
const journal: JournalMigration[] = [
  ...transitions.map((t) => ({ folderMillis: t.newCreatedAt, hash: t.newHash })),
  { folderMillis: baseline.createdAt, hash: baseline.hash },
];
const recordObjects: RequiredObject[] = PRODUCTION_LEDGER_CORRECTIONS.flatMap((c) =>
  c.kind === "record" ? [...c.requiredObjects] : [],
);

class InMemoryUnitOfWork implements ReleaseLineageUnitOfWork {
  readonly modes: NormalisationMode[] = [];
  archived: { rows: readonly ReleaseRowToArchive[]; releaseHead: string } | null = null;
  corrected: { corrections: readonly CorrectionToApply[]; releaseHead: string } | null = null;

  constructor(
    private readonly ledger: LedgerRow[],
    private readonly archive: ArchivedReleaseRow[] = [],
    private readonly applied: AppliedCorrectionRow[] = [],
    private readonly objects: RequiredObject[] = recordObjects,
  ) {}

  async run<T>(mode: NormalisationMode, work: (ledger: ReleaseLineageLedger) => Promise<T>) {
    this.modes.push(mode);
    return work({
      readLedger: async () => this.ledger,
      readArchive: async () => this.archive,
      readAppliedCorrections: async () => this.applied,
      readExistingObjects: async () => this.objects,
      correct: async (corrections, releaseHead) => {
        this.corrected = { corrections, releaseHead };
      },
      archive: async (rows, releaseHead) => {
        this.archived = { rows, releaseHead };
      },
    });
  }
}

/** Production's ledger: corrected rows in their original state, record rows absent. */
const releaseLedger: LedgerRow[] = [
  baseline,
  ...transitions.flatMap((t, index) =>
    t.originalCreatedAt === null || t.originalHash === null
      ? []
      : [{ id: index + 10, createdAt: t.originalCreatedAt, hash: t.originalHash }],
  ),
  ...APPROVED_RELEASE_ROWS.map((row, index) => ({
    id: index + 2,
    createdAt: row.releaseWhen,
    hash: row.sha256,
  })),
];

describe("normaliseReleaseLineage", () => {
  it("refuses an unapproved release head before opening a transaction", async () => {
    const unitOfWork = new InMemoryUnitOfWork(releaseLedger);
    await expect(
      normaliseReleaseLineage({ unitOfWork, journal, releaseHead: "6f5d6b8ed", mode: "apply" }),
    ).rejects.toThrow(/not the approved head/);
    expect(unitOfWork.modes).toEqual([]);
  });

  it("plans without writing on a dry run", async () => {
    const unitOfWork = new InMemoryUnitOfWork(releaseLedger);
    const report = await normaliseReleaseLineage({
      unitOfWork,
      journal,
      releaseHead: APPROVED_RELEASE_HEAD,
      mode: "dry-run",
    });
    expect(unitOfWork.modes).toEqual(["dry-run"]);
    expect(unitOfWork.archived).toBeNull();
    expect(unitOfWork.corrected).toBeNull();
    expect(report).toMatchObject({ wrote: false, plan: { status: "normalise" } });
  });

  it("corrects the ledger and archives the approved rows with the release head on apply", async () => {
    const unitOfWork = new InMemoryUnitOfWork(releaseLedger);
    const report = await normaliseReleaseLineage({
      unitOfWork,
      journal,
      releaseHead: APPROVED_RELEASE_HEAD,
      mode: "apply",
    });
    expect(report.wrote).toBe(true);
    expect(unitOfWork.corrected?.releaseHead).toBe(APPROVED_RELEASE_HEAD);
    expect(unitOfWork.corrected?.corrections.map((entry) => entry.correction)).toEqual(
      PRODUCTION_LEDGER_CORRECTIONS,
    );
    expect(unitOfWork.archived?.releaseHead).toBe(APPROVED_RELEASE_HEAD);
    expect(unitOfWork.archived?.rows.map((entry) => entry.row)).toEqual(APPROVED_RELEASE_ROWS);
  });

  it("refuses without writing when a record's objects are missing", async () => {
    const unitOfWork = new InMemoryUnitOfWork(releaseLedger, [], [], []);
    await expect(
      normaliseReleaseLineage({
        unitOfWork,
        journal,
        releaseHead: APPROVED_RELEASE_HEAD,
        mode: "apply",
      }),
    ).rejects.toThrow(/objects are missing/);
    expect(unitOfWork.corrected).toBeNull();
    expect(unitOfWork.archived).toBeNull();
  });

  it("writes nothing when already normalised", async () => {
    const archive = APPROVED_RELEASE_ROWS.map((row) => ({
      createdAt: row.releaseWhen,
      hash: row.sha256,
      releaseTag: row.releaseTag,
    }));
    const applied = transitions.map((t) => ({
      tag: t.correction.tag,
      kind: t.correction.kind,
      originalCreatedAt: t.originalCreatedAt,
      originalHash: t.originalHash,
      newCreatedAt: t.newCreatedAt,
      newHash: t.newHash,
    }));
    const normalised = journal.map((m, index) => ({
      id: index + 1,
      createdAt: m.folderMillis,
      hash: m.hash,
    }));
    const unitOfWork = new InMemoryUnitOfWork(normalised, archive, applied);
    const report = await normaliseReleaseLineage({
      unitOfWork,
      journal,
      releaseHead: APPROVED_RELEASE_HEAD,
      mode: "apply",
    });
    expect(report).toMatchObject({ wrote: false, plan: { status: "already-normalised" } });
    expect(unitOfWork.archived).toBeNull();
    expect(unitOfWork.corrected).toBeNull();
  });
});
