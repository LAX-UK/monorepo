import type {
  CatalogueHold,
  CodeRegistry,
  HoldWaitsFor,
} from "@auction/artwork-register-contracts";

/**
 * The hold store of the Zoho catalogue master (design 3.3, PR 3b): what the live inbound sync could
 * not apply, one open hold per record, field, reason and Zoho value. A re-check that no longer finds
 * a hold closes it; closed holds stay as the record's history.
 */
export type ZohoCatalogueHoldModule = "Products" | "Print_Products";
export type ZohoCatalogueHoldCloser = "recheck_zoho" | "recheck_lax" | "record_gone";

export type ZohoCatalogueOpenHold = CatalogueHold & {
  module: ZohoCatalogueHoldModule;
  zohoRecordId: string;
  holdKey: string;
  /** The original's Zoho Product id, for a run waiting for its original. */
  scopeRef: string | null;
  zohoModifiedAt: Date | null;
  openedAt: Date;
  checkedAt: Date;
};

export type ZohoCatalogueHoldReconcile = {
  module: ZohoCatalogueHoldModule;
  zohoRecordId: string;
  /** Every hold the re-check found, in order; an empty list closes every open hold. */
  holds: readonly CatalogueHold[];
  scopeRef: string | null;
  zohoModifiedAt: Date | null;
  /** Who closes the holds no longer found: a Zoho edit, or a LAX-side change. */
  closedBy: ZohoCatalogueHoldCloser;
  at: Date;
};

export interface IZohoCatalogueHoldStore {
  /**
   * Makes the record's open holds exactly `holds`, in one transaction: new ones opened, ones still
   * found marked checked, ones no longer found closed. Idempotent: the same list twice changes only
   * `checked_at`. Returns the counts and the holds now open.
   */
  reconcile(input: ZohoCatalogueHoldReconcile): Promise<{
    opened: number;
    closed: number;
    open: ZohoCatalogueOpenHold[];
  }>;
  /** The record's open holds, oldest first. */
  openFor(module: ZohoCatalogueHoldModule, zohoRecordId: string): Promise<ZohoCatalogueOpenHold[]>;
  /**
   * The records with an open hold waiting for one of these LAX changes, optionally only those
   * scoped to `scopeRef` (an original's Zoho Product id), by record id after a cursor.
   */
  recordsWaitingFor(input: {
    waitsFor: readonly HoldWaitsFor[];
    scopeRef?: string | null;
    afterRecordId?: string | null;
    limit: number;
  }): Promise<{ module: ZohoCatalogueHoldModule; zohoRecordId: string }[]>;
  /** The count of open holds and when the oldest opened (alerts, 2.5). */
  openSummary(): Promise<{ open: number; oldestOpenedAt: Date | null }>;
}

/** Who added registry entries: the backfill, or (PR 4) an Administrator in LAX Admin. */
export type CodeRegistryActor = "backfill" | `staff:${string}`;

/** LAX's code registries (design 10.2), append-only. */
export interface ICodeRegistryStore {
  read(): Promise<CodeRegistry>;
  /** True once anything is stored (the backfill has run). */
  hasEntries(): Promise<boolean>;
  /**
   * Adds entries that are not there yet; an entry already stored is left as it is (never renamed).
   * Returns how many of each were added.
   */
  add(
    entries: CodeRegistry,
    actor: CodeRegistryActor,
    at: Date,
  ): Promise<{ artists: number; collections: number; makers: number }>;
}
