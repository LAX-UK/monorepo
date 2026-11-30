import { describe, expect, it } from "vitest";
import {
  type ApprovedReleaseRow,
  type ProductionLedgerCorrection,
  correctionTransition,
  requiredObjectKey,
} from "./release-lineage-mapping.js";
import {
  type AppliedCorrectionRow,
  type ArchivedReleaseRow,
  type JournalMigration,
  type LedgerRow,
  ReleaseLineageRefusal,
  planReleaseLineageNormalisation,
} from "./release-lineage-normalisation.js";

const BASELINE = 300;
const journal: JournalMigration[] = [
  { folderMillis: 100, hash: "m100" },
  { folderMillis: 150, hash: "m150" },
  { folderMillis: 200, hash: "m200" },
  { folderMillis: 220, hash: "m220" },
  { folderMillis: 300, hash: "m300" },
  { folderMillis: 400, hash: "m400" },
  { folderMillis: 450, hash: "r450" },
  { folderMillis: 500, hash: "m500" },
];
const approvedRows: ApprovedReleaseRow[] = [
  {
    releaseTag: "r400",
    releaseWhen: 400,
    sha256: "r400",
    disposition: { kind: "adopt", mainTag: "m600", mainWhen: 600 },
  },
  {
    releaseTag: "r450",
    releaseWhen: 450,
    sha256: "r450",
    disposition: { kind: "adopt", mainTag: "m450", mainWhen: 450 },
  },
  {
    releaseTag: "r700",
    releaseWhen: 700,
    sha256: "r700",
    disposition: { kind: "archive-only", reason: "x" },
  },
];
const record: ProductionLedgerCorrection = {
  kind: "record",
  tag: "c150",
  reason: "r",
  when: 150,
  hash: "m150",
  requiredObjects: [
    { kind: "table", name: "t150" },
    { kind: "constraint", table: "t150", name: "t150_check", type: "check" },
  ],
};
const restamp: ProductionLedgerCorrection = {
  kind: "restamp",
  tag: "c200",
  reason: "r",
  hash: "m200",
  productionWhen: 250,
  mainWhen: 200,
};
const rehash: ProductionLedgerCorrection = {
  kind: "rehash",
  tag: "c220",
  reason: "r",
  when: 220,
  productionHash: "p220",
  mainHash: "m220",
};
const approvedCorrections = [record, restamp, rehash];
const allObjects = new Set(record.requiredObjects.map(requiredObjectKey));

/** Production's ledger: no row for 150, 200 at its old stamp, 220 with its original hash. */
const prefix: LedgerRow[] = [
  { id: 1, createdAt: 100, hash: "m100" },
  { id: 2, createdAt: 250, hash: "m200" },
  { id: 3, createdAt: 220, hash: "p220" },
  { id: 4, createdAt: 300, hash: "m300" },
];
const releaseHead: LedgerRow[] = [
  ...prefix,
  { id: 5, createdAt: 400, hash: "r400" },
  { id: 6, createdAt: 450, hash: "r450" },
  { id: 7, createdAt: 700, hash: "r700" },
];
const normalisedPrefix: LedgerRow[] = journal
  .filter((m) => m.folderMillis <= BASELINE)
  .map((m, index) => ({ id: index + 1, createdAt: m.folderMillis, hash: m.hash }));
const archived: ArchivedReleaseRow[] = approvedRows.map((row) => ({
  createdAt: row.releaseWhen,
  hash: row.sha256,
  releaseTag: row.releaseTag,
}));
const appliedCorrections: AppliedCorrectionRow[] = approvedCorrections.map((correction) => {
  const t = correctionTransition(correction);
  return { tag: correction.tag, kind: correction.kind, ...t };
});

type PlanOverrides = {
  archive?: ArchivedReleaseRow[];
  applied?: AppliedCorrectionRow[];
  objects?: ReadonlySet<string>;
};

function plan(ledger: LedgerRow[], overrides: PlanOverrides = {}) {
  return planReleaseLineageNormalisation({
    ledger,
    archive: overrides.archive ?? [],
    appliedCorrections: overrides.applied ?? [],
    existingObjects: overrides.objects ?? allObjects,
    journal,
    approvedRows,
    approvedCorrections,
    baselineWhen: BASELINE,
  });
}

function refusal(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(ReleaseLineageRefusal);
    return (error as Error).message;
  }
  throw new Error("Expected a refusal");
}

describe("release lineage normalisation plan: fresh production ledger", () => {
  it("plans the three corrections and archives every release row", () => {
    expect(plan(releaseHead)).toEqual({
      status: "normalise",
      corrections: [
        { ledgerId: null, correction: record },
        { ledgerId: 2, correction: restamp },
        { ledgerId: 3, correction: rehash },
      ],
      rows: [
        { ledgerId: 5, row: approvedRows[0] },
        { ledgerId: 6, row: approvedRows[1] },
        { ledgerId: 7, row: approvedRows[2] },
      ],
    });
  });

  it("plans regardless of the order rows come back in", () => {
    expect(plan([...releaseHead].reverse())).toMatchObject({ status: "normalise" });
  });

  it("refuses a restamp row with another hash, naming the approved one", () => {
    const changed = releaseHead.map((row) => (row.id === 2 ? { ...row, hash: "x" } : row));
    expect(refusal(() => plan(changed))).toBe(
      "Ledger row 250 holds x, not the approved c200 production hash m200. Nothing was changed.",
    );
  });

  it("refuses a restamp row at another stamp", () => {
    const moved = releaseHead.map((row) => (row.id === 2 ? { ...row, createdAt: 260 } : row));
    expect(refusal(() => plan(moved))).toMatch(/Unknown ledger row at 260/);
  });

  it("refuses a rehash row that holds neither production's nor main's hash", () => {
    const changed = releaseHead.map((row) => (row.id === 3 ? { ...row, hash: "x" } : row));
    expect(refusal(() => plan(changed))).toMatch(
      /Ledger row 220 holds x, not the approved c220 production hash p220/,
    );
  });

  it("refuses a record whose objects are missing", () => {
    const message = refusal(() => plan(releaseHead, { objects: new Set(["table:t150"]) }));
    expect(message).toMatch(
      /c150 has no ledger row and its objects are missing \(constraint:t150\.t150_check\)/,
    );
  });

  it("refuses when a record's row already exists, as a partly corrected ledger", () => {
    const partial = [...releaseHead, { id: 8, createdAt: 150, hash: "m150" }];
    expect(refusal(() => plan(partial))).toMatch(/already holds a row at 150 for c150/);
  });

  it("refuses a ledger with one correction already applied", () => {
    const partial = releaseHead.map((row) => (row.id === 3 ? { ...row, hash: "m220" } : row));
    expect(refusal(() => plan(partial))).toMatch(
      /does not hold the approved production row for c220; it is partly corrected/,
    );
  });

  it("refuses a restamp whose main stamp is already taken", () => {
    const taken = [...releaseHead, { id: 8, createdAt: 200, hash: "m200" }];
    expect(refusal(() => plan(taken))).toMatch(/c200 cannot move to 200/);
  });

  it("refuses an unknown row above the baseline", () => {
    const extra = [...releaseHead, { id: 9, createdAt: 800, hash: "x" }];
    expect(refusal(() => plan(extra))).toBe(
      "Unknown ledger row at 800 (hash x). Nothing was changed.",
    );
  });

  it("refuses a main row above the baseline before normalisation", () => {
    expect(refusal(() => plan([...releaseHead, { id: 9, createdAt: 500, hash: "m500" }]))).toMatch(
      /Unknown ledger row at 500/,
    );
  });

  it("refuses a release row with a changed hash", () => {
    const changed = releaseHead.map((row) => (row.createdAt === 450 ? { ...row, hash: "y" } : row));
    expect(refusal(() => plan(changed))).toMatch(
      /Ledger row 450 holds y, not the approved r450 hash r450/,
    );
  });

  it("refuses a ledger that is not at the approved head (a release row is missing)", () => {
    expect(refusal(() => plan(releaseHead.filter((row) => row.createdAt !== 700)))).toMatch(
      /no r700 row at 700; it is not at the approved release head/,
    );
  });

  it("refuses an unknown or changed row in the shared prefix", () => {
    expect(refusal(() => plan([{ id: 9, createdAt: 120, hash: "z" }, ...releaseHead]))).toMatch(
      /Unknown ledger row at 120/,
    );
    const changed = releaseHead.map((row) => (row.createdAt === 100 ? { ...row, hash: "z" } : row));
    expect(refusal(() => plan(changed))).toMatch(/Ledger row 100 does not hold main's hash/);
  });

  it("refuses a main migration missing from the ledger that no correction covers", () => {
    expect(refusal(() => plan(releaseHead.filter((row) => row.createdAt !== 100)))).toMatch(
      /no row for main's migration at 100/,
    );
  });

  it("refuses a ledger that does not reach the baseline", () => {
    expect(refusal(() => plan(prefix.slice(0, 3)))).toMatch(
      /does not reach the shared baseline 300/,
    );
  });

  it("refuses duplicate stamps", () => {
    expect(refusal(() => plan([...releaseHead, { id: 9, createdAt: 400, hash: "r400" }]))).toMatch(
      /two rows at 400/,
    );
  });

  it("lists every discrepancy in one refusal", () => {
    const broken = releaseHead
      .map((row) => (row.id === 2 ? { ...row, hash: "x" } : row))
      .map((row) => (row.id === 6 ? { ...row, hash: "y" } : row))
      .concat({ id: 9, createdAt: 800, hash: "z" });
    const message = refusal(() => plan(broken, { objects: new Set() }));
    expect(message).toMatch(/^4 problems:/);
    expect(message).toMatch(/Ledger row 250 holds x/);
    expect(message).toMatch(/c150 has no ledger row and its objects are missing/);
    expect(message).toMatch(/Ledger row 450 holds y/);
    expect(message).toMatch(/Unknown ledger row at 800/);
    expect(message).toMatch(/Nothing was changed\.$/);
  });
});

describe("release lineage normalisation plan: already normalised", () => {
  const done = { archive: archived, applied: appliedCorrections };

  it("reports an already normalised ledger, before and after main's migrations ran", () => {
    expect(plan(normalisedPrefix, done)).toEqual({
      status: "already-normalised",
      mainRowsAboveBaseline: 0,
    });
    const migrated = [
      ...normalisedPrefix,
      { id: 10, createdAt: 400, hash: "m400" },
      { id: 11, createdAt: 450, hash: "r450" },
      { id: 12, createdAt: 500, hash: "m500" },
    ];
    expect(plan(migrated, done)).toEqual({
      status: "already-normalised",
      mainRowsAboveBaseline: 3,
    });
  });

  it("refuses when the archive exists but release rows are still in the ledger", () => {
    const stale = [...normalisedPrefix, { id: 20, createdAt: 400, hash: "r400" }];
    expect(refusal(() => plan(stale, done))).toMatch(
      /Ledger row 400 is neither a main migration nor in the archive/,
    );
  });

  it("refuses an incomplete or extended archive", () => {
    expect(refusal(() => plan(normalisedPrefix, { ...done, archive: archived.slice(1) }))).toMatch(
      /archive does not hold the approved r400 row/,
    );
    const extended = [...archived, { createdAt: 900, hash: "q", releaseTag: "r900" }];
    expect(refusal(() => plan(normalisedPrefix, { ...done, archive: extended }))).toMatch(
      /archive holds rows the approved head does not/,
    );
  });

  it("with no approved corrections, an archive alone is already normalised and none is fresh", () => {
    const base = {
      existingObjects: allObjects,
      journal,
      approvedRows,
      approvedCorrections: [],
      baselineWhen: BASELINE,
    };
    expect(
      planReleaseLineageNormalisation({
        ...base,
        ledger: normalisedPrefix,
        archive: archived,
        appliedCorrections: [],
      }),
    ).toMatchObject({ status: "already-normalised" });
    expect(
      planReleaseLineageNormalisation({
        ...base,
        ledger: normalisedPrefix.concat(releaseHead.slice(4).map((r) => ({ ...r, id: r.id + 20 }))),
        archive: [],
        appliedCorrections: [],
      }),
    ).toMatchObject({ status: "normalise", corrections: [] });
  });

  it("refuses a partial state: archive without corrections, or corrections without archive", () => {
    expect(refusal(() => plan(normalisedPrefix, { archive: archived }))).toMatch(
      /archive has rows but the corrections table has none/,
    );
    expect(refusal(() => plan(normalisedPrefix, { applied: appliedCorrections }))).toMatch(
      /corrections table has rows but the release lineage archive has none/,
    );
  });

  it("refuses a corrections table that is incomplete, altered or extended", () => {
    expect(
      refusal(() => plan(normalisedPrefix, { ...done, applied: appliedCorrections.slice(1) })),
    ).toMatch(/does not hold the approved c150 correction/);
    const altered = appliedCorrections.map((row) =>
      row.tag === "c220" ? { ...row, originalHash: "other" } : row,
    );
    expect(refusal(() => plan(normalisedPrefix, { ...done, applied: altered }))).toMatch(
      /does not hold the approved c220 correction/,
    );
    const extended = [
      ...appliedCorrections,
      { ...appliedCorrections[0], tag: "c999" } as AppliedCorrectionRow,
    ];
    expect(refusal(() => plan(normalisedPrefix, { ...done, applied: extended }))).toMatch(
      /corrections table holds rows the approved list does not/,
    );
  });

  it("refuses a ledger prefix that no longer equals main's journal", () => {
    const edited = normalisedPrefix.map((row) =>
      row.createdAt === 200 ? { ...row, hash: "z" } : row,
    );
    expect(refusal(() => plan(edited, done))).toMatch(/Ledger row 200 does not hold main's hash/);
    const missing = normalisedPrefix.filter((row) => row.createdAt !== 150);
    expect(refusal(() => plan(missing, done))).toMatch(/no row for main's migration at 150/);
  });
});
