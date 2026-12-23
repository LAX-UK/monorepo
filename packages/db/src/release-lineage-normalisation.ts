import {
  APPROVED_RELEASE_ROWS,
  type ApprovedReleaseRow,
  PRODUCTION_LEDGER_CORRECTIONS,
  type ProductionLedgerCorrection,
  RELEASE_LINEAGE_BASELINE,
  correctionTransition,
  requiredObjectKey,
} from "./release-lineage-mapping.js";

/**
 * Pure verification for release lineage normalisation: given what the ledger, the archive and
 * the corrections table hold, decide whether to correct and archive, report that it is already
 * done, or refuse. No I/O; the writer adapter (`release-lineage-archive.ts`) carries out a
 * `normalise` plan. Every discrepancy is collected, so a refusal lists them all at once.
 */

export type LedgerRow = { id: number; hash: string; createdAt: number };

export type ArchivedReleaseRow = { hash: string; createdAt: number; releaseTag: string };

/** A correction as stored in `drizzle.__release_lineage_corrections`. */
export type AppliedCorrectionRow = {
  tag: string;
  kind: ProductionLedgerCorrection["kind"];
  originalCreatedAt: number | null;
  originalHash: string | null;
  newCreatedAt: number;
  newHash: string;
};

/** A main journal migration as the runner sees it: stamp and SQL hash. */
export type JournalMigration = { folderMillis: number; hash: string };

export type ReleaseRowToArchive = { ledgerId: number; row: ApprovedReleaseRow };

/** `ledgerId` is the row to update; null for a `record`, which inserts a new row. */
export type CorrectionToApply = { ledgerId: number | null; correction: ProductionLedgerCorrection };

export type NormalisationPlan =
  | {
      status: "normalise";
      corrections: readonly CorrectionToApply[];
      rows: readonly ReleaseRowToArchive[];
    }
  | { status: "already-normalised"; mainRowsAboveBaseline: number };

export type NormalisationInput = {
  ledger: readonly LedgerRow[];
  archive: readonly ArchivedReleaseRow[];
  appliedCorrections: readonly AppliedCorrectionRow[];
  /** Keys (`requiredObjectKey`) of the required objects that exist in the database. */
  existingObjects: ReadonlySet<string>;
  journal: readonly JournalMigration[];
  approvedRows?: readonly ApprovedReleaseRow[];
  approvedCorrections?: readonly ProductionLedgerCorrection[];
  baselineWhen?: number;
};

export class ReleaseLineageRefusal extends Error {
  override readonly name = "ReleaseLineageRefusal";
}

function refuse(issues: readonly string[]): never {
  const message =
    issues.length === 1
      ? `${issues[0]}. Nothing was changed.`
      : `${issues.length} problems:\n${issues.map((issue) => `  - ${issue}`).join("\n")}\nNothing was changed.`;
  throw new ReleaseLineageRefusal(message);
}

function indexByStamp<T extends { createdAt: number }>(
  rows: readonly T[],
  what: string,
  issues: string[],
) {
  const byStamp = new Map<number, T>();
  for (const row of rows) {
    if (byStamp.has(row.createdAt)) issues.push(`The ${what} holds two rows at ${row.createdAt}`);
    byStamp.set(row.createdAt, row);
  }
  return byStamp;
}

/** Where a ledger row would have to sit for this correction still to be needed. */
function ledgerStateBefore(correction: ProductionLedgerCorrection) {
  const { originalCreatedAt, originalHash } = correctionTransition(correction);
  return { createdAt: originalCreatedAt, hash: originalHash };
}

/**
 * Fresh production ledger, up to the baseline: every row is main's own, or exactly one of the
 * approved corrections is still to be applied. All corrections must be pending: a ledger with
 * only some of them applied was touched by hand.
 */
function planCorrections(
  prefix: readonly LedgerRow[],
  journalByStamp: ReadonlyMap<number, string>,
  approved: readonly ProductionLedgerCorrection[],
  existingObjects: ReadonlySet<string>,
  baselineWhen: number,
  issues: string[],
): CorrectionToApply[] {
  const ledgerStamps = new Set(prefix.map((row) => row.createdAt));
  const updates = new Map<ProductionLedgerCorrection, number>();
  const explained = new Set<ProductionLedgerCorrection>();
  const statedFor = (row: LedgerRow) =>
    approved.find((c) => ledgerStateBefore(c).createdAt === row.createdAt);

  for (const row of prefix) {
    const mainHash = journalByStamp.get(row.createdAt);
    if (mainHash === row.hash) continue;
    const correction = statedFor(row);
    if (!correction) {
      issues.push(
        mainHash === undefined
          ? `Unknown ledger row at ${row.createdAt}`
          : `Ledger row ${row.createdAt} does not hold main's hash`,
      );
    } else if (ledgerStateBefore(correction).hash !== row.hash) {
      explained.add(correction);
      issues.push(
        `Ledger row ${row.createdAt} holds ${row.hash}, not the approved ${correction.tag} production hash ${ledgerStateBefore(correction).hash}`,
      );
    } else {
      updates.set(correction, row.id);
    }
  }

  const correctedStamps = new Set(approved.map((c) => correctionTransition(c).newCreatedAt));
  for (const stamp of journalByStamp.keys()) {
    if (stamp <= baselineWhen && !ledgerStamps.has(stamp) && !correctedStamps.has(stamp)) {
      issues.push(`The ledger has no row for main's migration at ${stamp}`);
    }
  }

  const planned: CorrectionToApply[] = [];
  for (const correction of approved) {
    const { newCreatedAt, newHash } = correctionTransition(correction);
    if (journalByStamp.get(newCreatedAt) !== newHash) {
      issues.push(
        `Main's journal has no ${correction.tag} at ${newCreatedAt} with the approved hash`,
      );
      continue;
    }
    if (correction.kind === "record") {
      if (ledgerStamps.has(newCreatedAt)) {
        issues.push(
          `The ledger already holds a row at ${newCreatedAt} for ${correction.tag}, which should have none; review it by hand`,
        );
        continue;
      }
      const missing = correction.requiredObjects
        .filter((object) => !existingObjects.has(requiredObjectKey(object)))
        .map(requiredObjectKey);
      if (missing.length > 0) {
        issues.push(
          `${correction.tag} has no ledger row and its objects are missing (${missing.join(", ")}), so it cannot be recorded as applied`,
        );
        continue;
      }
      planned.push({ ledgerId: null, correction });
      continue;
    }
    const ledgerId = updates.get(correction);
    if (ledgerId === undefined) {
      if (explained.has(correction)) continue;
      issues.push(
        `The ledger does not hold the approved production row for ${correction.tag}; it is partly corrected or not production's ledger`,
      );
    } else if (correction.kind === "restamp" && ledgerStamps.has(newCreatedAt)) {
      issues.push(
        `${correction.tag} cannot move to ${newCreatedAt}: the ledger already has a row there`,
      );
    } else {
      planned.push({ ledgerId, correction });
    }
  }
  return planned;
}

/** Every migration main ships up to the baseline must have a ledger row, and nothing extra. */
function verifyPrefixIsMains(
  prefix: readonly LedgerRow[],
  journal: readonly JournalMigration[],
  baselineWhen: number,
  issues: string[],
): void {
  const ledgerByStamp = new Map(prefix.map((row) => [row.createdAt, row.hash]));
  const journalByStamp = new Map(journal.map((m) => [m.folderMillis, m.hash]));
  for (const row of prefix) {
    const expected = journalByStamp.get(row.createdAt);
    if (expected === undefined) issues.push(`Unknown ledger row at ${row.createdAt}`);
    else if (expected !== row.hash) {
      issues.push(`Ledger row ${row.createdAt} does not hold main's hash`);
    }
  }
  for (const migration of journal) {
    if (migration.folderMillis <= baselineWhen && !ledgerByStamp.has(migration.folderMillis)) {
      issues.push(`The ledger has no row for main's migration at ${migration.folderMillis}`);
    }
  }
}

/** Fresh production ledger: the rows above the baseline must be exactly the approved head's. */
function planArchive(
  above: readonly LedgerRow[],
  approvedRows: readonly ApprovedReleaseRow[],
  issues: string[],
): ReleaseRowToArchive[] {
  const approvedByStamp = new Map(approvedRows.map((row) => [row.releaseWhen, row]));
  const rows: ReleaseRowToArchive[] = [];
  for (const ledgerRow of above) {
    const approved = approvedByStamp.get(ledgerRow.createdAt);
    if (!approved) {
      issues.push(`Unknown ledger row at ${ledgerRow.createdAt} (hash ${ledgerRow.hash})`);
    } else if (approved.sha256 !== ledgerRow.hash) {
      issues.push(
        `Ledger row ${ledgerRow.createdAt} holds ${ledgerRow.hash}, not the approved ${approved.releaseTag} hash ${approved.sha256}`,
      );
    } else {
      rows.push({ ledgerId: ledgerRow.id, row: approved });
    }
  }
  const present = new Set(above.map((row) => row.createdAt));
  for (const approved of approvedRows) {
    if (!present.has(approved.releaseWhen)) {
      issues.push(
        `The ledger has no ${approved.releaseTag} row at ${approved.releaseWhen}; it is not at the approved release head`,
      );
    }
  }
  return rows;
}

function sameCorrection(applied: AppliedCorrectionRow, approved: ProductionLedgerCorrection) {
  const t = correctionTransition(approved);
  return (
    applied.kind === approved.kind &&
    applied.originalCreatedAt === t.originalCreatedAt &&
    applied.originalHash === t.originalHash &&
    applied.newCreatedAt === t.newCreatedAt &&
    applied.newHash === t.newHash
  );
}

/** The corrections table must hold exactly the approved corrections. */
function verifyAppliedCorrections(
  applied: readonly AppliedCorrectionRow[],
  approved: readonly ProductionLedgerCorrection[],
  issues: string[],
): void {
  for (const correction of approved) {
    const row = applied.find((entry) => entry.tag === correction.tag);
    if (!row || !sameCorrection(row, correction)) {
      issues.push(
        `The corrections table does not hold the approved ${correction.tag} correction; review it by hand`,
      );
    }
  }
  if (applied.length !== approved.length) {
    issues.push("The corrections table holds rows the approved list does not; review it by hand");
  }
}

/**
 * Already normalised: the archive holds exactly the approved release rows, the corrections
 * table exactly the approved corrections, the ledger up to the baseline equals main's journal,
 * and anything above must be main's own migrations recorded by the runner since.
 */
function verifyAlreadyNormalised(
  input: NormalisationInput,
  prefix: readonly LedgerRow[],
  above: readonly LedgerRow[],
  approvedRows: readonly ApprovedReleaseRow[],
  approvedCorrections: readonly ProductionLedgerCorrection[],
  baselineWhen: number,
  issues: string[],
): void {
  const archiveByStamp = indexByStamp(input.archive, "release lineage archive", issues);
  for (const approved of approvedRows) {
    const archived = archiveByStamp.get(approved.releaseWhen);
    if (!archived || archived.hash !== approved.sha256) {
      issues.push(
        `The release lineage archive does not hold the approved ${approved.releaseTag} row; review it by hand`,
      );
    }
  }
  if (input.archive.length !== approvedRows.length) {
    issues.push(
      "The release lineage archive holds rows the approved head does not; review it by hand",
    );
  }
  verifyAppliedCorrections(input.appliedCorrections, approvedCorrections, issues);
  verifyPrefixIsMains(prefix, input.journal, baselineWhen, issues);
  const journalByStamp = new Map(input.journal.map((m) => [m.folderMillis, m.hash]));
  for (const row of above) {
    if (journalByStamp.get(row.createdAt) !== row.hash) {
      issues.push(
        `Ledger row ${row.createdAt} is neither a main migration nor in the archive; review it by hand`,
      );
    }
  }
}

export function planReleaseLineageNormalisation(input: NormalisationInput): NormalisationPlan {
  const approvedRows = input.approvedRows ?? APPROVED_RELEASE_ROWS;
  const approvedCorrections = input.approvedCorrections ?? PRODUCTION_LEDGER_CORRECTIONS;
  const baselineWhen = input.baselineWhen ?? RELEASE_LINEAGE_BASELINE.when;
  const issues: string[] = [];
  indexByStamp(input.ledger, "ledger", issues);
  const journalByStamp = new Map(input.journal.map((m) => [m.folderMillis, m.hash]));

  const prefix = input.ledger.filter((row) => row.createdAt <= baselineWhen);
  const above = input.ledger
    .filter((row) => row.createdAt > baselineWhen)
    .sort((a, b) => a.createdAt - b.createdAt);
  if (!prefix.some((row) => row.createdAt === baselineWhen)) {
    issues.push(`The ledger does not reach the shared baseline ${baselineWhen}`);
  }

  const archived = input.archive.length > 0;
  const hasCorrectionRows = input.appliedCorrections.length > 0;
  const fresh = !archived && !hasCorrectionRows;
  const done = archived && (approvedCorrections.length === 0 || hasCorrectionRows);
  if (!fresh && !done) {
    issues.push(
      archived
        ? "The release lineage archive has rows but the corrections table has none; normalisation was interrupted or edited by hand"
        : "The corrections table has rows but the release lineage archive has none; normalisation was interrupted or edited by hand",
    );
  }

  if (done) {
    verifyAlreadyNormalised(
      input,
      prefix,
      above,
      approvedRows,
      approvedCorrections,
      baselineWhen,
      issues,
    );
    if (issues.length > 0) refuse(issues);
    return { status: "already-normalised", mainRowsAboveBaseline: above.length };
  }

  if (fresh) {
    const corrections = planCorrections(
      prefix,
      journalByStamp,
      approvedCorrections,
      input.existingObjects,
      baselineWhen,
      issues,
    );
    const rows = planArchive(above, approvedRows, issues);
    if (issues.length > 0) refuse(issues);
    return { status: "normalise", corrections, rows };
  }
  return refuse(issues);
}
