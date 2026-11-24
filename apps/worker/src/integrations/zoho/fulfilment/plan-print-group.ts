import type { PrintGroupFacts } from "./print-group-facts.js";

/** The fields LAX fills on a Print_Products record, keyed by Zoho's API names. */
export type PrintProductFields = {
  Print_Group_ID: string;
  Total_Edition_Quantity: number;
  /**
   * The plan of a numbered run, as counts. Null (left alone in Zoho) for an open run, which uses
   * the Open_Ratio_* parts instead (#1574 §1.3).
   */
  Collector_Allocation: number | null;
  Artist_Allocation: number | null;
  LAX_Allocation: number | null;
  /** Open runs only: the ratio parts, which are not counts. Null for a numbered run. */
  Open_Ratio_Collector?: number | null;
  Open_Ratio_Artist?: number | null;
  Open_Ratio_LAX?: number | null;
  Edition_Type: "Numbered" | "Open" | null;
  /** The original's Zoho Product; null when the original has none. */
  Linked_Original_Artwork: string | null;
};

/**
 * The fields LAX fills on an Edition_Ledgers record: one counter record per group. The
 * `Assigned_To_*` counters (prints sold, paid and unreleased, per bucket) and `Print_Sold` belong
 * to the order mirror, which knows what has sold; until then they are left out rather than filled
 * with the run's planned allocation.
 */
export type EditionLedgerFields = {
  LAX_Mirror_Key: string;
  /** The Print_Products record the ledger counts. */
  Linked_Print_Product_Group: string;
  Total_Edition: number;
  /**
   * Open runs only: prints held for the collector while the original is unsold, not yet sold. A
   * separate count from LAX's own; 0 once the original has sold. Null for a numbered run.
   */
  Held_For_Collector?: number | null;
};

/**
 * Whether the Zoho fields the collector share adds (Open_Ratio_* on Print_Products,
 * Held_For_Collector on Edition_Ledgers) exist yet. Until the Zoho admin adds them they are
 * neither read nor written, so the mirror keeps working.
 */
export type PrintGroupFieldOptions = { collectorShare: boolean };

const NO_COLLECTOR_SHARE_FIELDS: PrintGroupFieldOptions = { collectorShare: false };

/** What Zoho holds now for a group; absent records are null. */
export type ZohoPrintGroupState = {
  printProduct: { id: string; fields: Partial<PrintProductFields> } | null;
  ledger: { id: string; fields: Partial<EditionLedgerFields> } | null;
};

export function wantedPrintProduct(
  code: string,
  facts: PrintGroupFacts,
  options: PrintGroupFieldOptions = NO_COLLECTOR_SHARE_FIELDS,
): PrintProductFields {
  const open = facts.editionType === "Open";
  return {
    Print_Group_ID: code,
    Total_Edition_Quantity: facts.total,
    // The *_Allocation fields are a numbered run's plan only; an open run's are left as they are
    // (the catalogue migration blanks them, #1574 §4.2).
    Collector_Allocation: open ? null : facts.collector,
    Artist_Allocation: open ? null : facts.artist,
    LAX_Allocation: open ? null : facts.lax,
    ...(options.collectorShare
      ? {
          Open_Ratio_Collector: facts.openRatio?.collector ?? null,
          Open_Ratio_Artist: facts.openRatio?.artist ?? null,
          Open_Ratio_LAX: facts.openRatio?.lax ?? null,
        }
      : {}),
    Edition_Type: facts.editionType,
    Linked_Original_Artwork: facts.original?.zohoProductId ?? null,
  };
}

export function ledgerMirrorKey(code: string): string {
  return `group:${code}`;
}

export function wantedLedger(
  code: string,
  facts: PrintGroupFacts,
  printProductId: string,
  options: PrintGroupFieldOptions = NO_COLLECTOR_SHARE_FIELDS,
): EditionLedgerFields {
  return {
    LAX_Mirror_Key: ledgerMirrorKey(code),
    Linked_Print_Product_Group: printProductId,
    Total_Edition: facts.total,
    ...(options.collectorShare
      ? { Held_For_Collector: facts.editionType === "Open" ? facts.heldForCollector : null }
      : {}),
  };
}

/** The wanted fields that differ from what Zoho holds; empty when Zoho already agrees. */
export function differingFields<T extends Record<string, unknown>>(
  wanted: T,
  current: Partial<T> | null,
): Partial<T> {
  const changed: Partial<T> = {};
  for (const key of Object.keys(wanted) as (keyof T)[]) {
    // A field LAX has no value for is left alone rather than blanked in Zoho.
    if (wanted[key] === null) continue;
    if (current?.[key] !== wanted[key]) changed[key] = wanted[key];
  }
  return changed;
}

/**
 * Each field LAX would write that Zoho holds otherwise, with both values: what the group mirror's
 * shadow reports while Zoho is the catalogue master (design zoho-catalogue-master 4.3 step 3).
 * A field LAX has no value for is left out, as in the write.
 */
export function shadowDifferences<T extends Record<string, unknown>>(
  wanted: T,
  current: Partial<T> | null,
): Record<string, { lax: unknown; zoho: unknown }> {
  const changed = differingFields(wanted, current);
  return Object.fromEntries(
    Object.keys(changed).map((key) => [key, { lax: wanted[key], zoho: current?.[key] ?? null }]),
  );
}

/** The Print_Products write, or null when the record already agrees. */
export function planPrintProduct(
  code: string,
  facts: PrintGroupFacts,
  zoho: ZohoPrintGroupState,
  options: PrintGroupFieldOptions = NO_COLLECTOR_SHARE_FIELDS,
): PrintProductFields | null {
  const wanted = wantedPrintProduct(code, facts, options);
  const changed = differingFields(wanted, zoho.printProduct?.fields ?? null);
  return Object.keys(changed).length > 0 ? wanted : null;
}

/** The Edition_Ledgers write, or null when the record already agrees. */
export function planLedger(
  code: string,
  facts: PrintGroupFacts,
  zoho: ZohoPrintGroupState,
  printProductId: string,
  options: PrintGroupFieldOptions = NO_COLLECTOR_SHARE_FIELDS,
): EditionLedgerFields | null {
  const wanted = wantedLedger(code, facts, printProductId, options);
  const changed = differingFields(wanted, zoho.ledger?.fields ?? null);
  return Object.keys(changed).length > 0 ? wanted : null;
}
