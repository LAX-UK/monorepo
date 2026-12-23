import type {
  MigrationZohoLedger,
  MigrationZohoRun,
  ZohoSyncShown,
  ZohoWrite,
} from "@auction/artwork-register-contracts";
import type { CrmCoqlQuery, CrmFieldValue, CrmGateway } from "../../../crm/crm-gateway.js";
import { escapeCoqlString } from "../../artwork/coql.js";
import { refused } from "../../fulfilment/zoho-print-modules.js";
import { CATALOGUE_COQL_PAGE_SIZE, CATALOGUE_PRINT_RUN_FIELDS } from "../catalogue-coql.js";
import { toCataloguePrintRun, zohoValue } from "../to-catalogue-records.js";
import type { CatalogueMigrationZoho, MigrationZohoSku } from "./migration-ports.js";

const { text, lookupId, num, pence } = zohoValue;

/**
 * Every `Print_Products` field the migration compares or writes (design 1.3): the inbound print
 * sync's own fields (PR 2), read the same way, plus the proofs and the `LAX_*` limits.
 */
export const MIGRATION_PRINT_RUN_FIELDS = [
  ...CATALOGUE_PRINT_RUN_FIELDS.filter((field) => field !== "Modified_Time"),
  "Proofs_AP",
  "Proofs_PP",
  "Proofs_HC",
  "Proofs_BAT",
  "LAX_First_Sale",
  "LAX_Highest_Number_Allocated",
  "LAX_Allocated_COL",
  "LAX_Allocated_ART",
  "LAX_Allocated_LAX",
  "LAX_Price_Floor",
] as const;

export const MIGRATION_LEDGER_FIELDS = [
  "id",
  "LAX_Mirror_Key",
  "Linked_Print_Product_Group",
  "Total_Edition",
  "Assigned_To_Client",
  "Assigned_To_Artist",
  "Assigned_To_LAX",
  "Print_Sold",
  "Held_For_Collector",
] as const;

const SKU_FIELDS = ["id", "SKU", "Linked_Print_Product_Group"] as const;

/**
 * The live inbound sync's read of one run before it writes back (PR 3b): the migration's fields
 * and what Zoho shows of LAX's sync. Read only in `live` mode, so the dry run's queries, which run
 * before the Zoho admin has made every field, never name these.
 */
export const LIVE_PRINT_RUN_FIELDS = [
  ...MIGRATION_PRINT_RUN_FIELDS,
  "LAX_Sync_State",
  "LAX_Sync_Issue",
] as const;

const LIVE_PRODUCT_FIELDS = [
  "id",
  "Reference_Stock_Code",
  "LAX_Sync_State",
  "LAX_Sync_Issue",
] as const;

/** A run as the live sync reads it: the migration's record and LAX's sync as Zoho shows it. */
export type LiveZohoRun = MigrationZohoRun & ZohoSyncShown;

/** A Product's LAX-owned fields as the live sync reads them. */
export type LiveZohoProduct = ZohoSyncShown & { id: string; stockCode: string | null };

export function toLiveZohoRun(row: Record<string, unknown>): LiveZohoRun | null {
  const run = toMigrationZohoRun(row);
  if (!run) return null;
  return { ...run, laxSyncState: text(row.LAX_Sync_State), laxSyncIssue: text(row.LAX_Sync_Issue) };
}

/** Lookup fields: written as `{ id }`. */
const LOOKUPS = new Set([
  "Linked_Original_Artwork",
  "Main_Print_Run",
  "Linked_Print_Product_Group",
]);

/**
 * A page of a module by id, oldest first: every later page reads strictly after the last id
 * returned, from offset 0, so nothing pages by offset (Zoho refuses offsets beyond 2,000).
 */
export function migrationPageQuery(
  module: "Print_Products" | "Edition_Ledgers" | "Print_SKUs",
  fields: readonly string[],
  afterId: string | null,
  pageSize: number = CATALOGUE_COQL_PAGE_SIZE,
): string {
  const where = afterId ? `id > '${escapeCoqlString(afterId)}'` : "id is not null";
  return `select ${fields.join(", ")} from ${module} where ${where} order by id asc limit 0, ${pageSize}`;
}

/**
 * Reads one `Print_Products` row: PR 2's `toCataloguePrintRun` for every field the inbound sync
 * reads, so the migration's matching can never read a field differently, plus the proofs and the
 * `LAX_*` limits.
 */
export function toMigrationZohoRun(row: Record<string, unknown>): MigrationZohoRun | null {
  const run = toCataloguePrintRun(row);
  if (!run) return null;
  const { modifiedAt: _modifiedAt, ...shared } = run;
  const firstSale = text(row.LAX_First_Sale);
  return {
    ...shared,
    proofsAp: num(row.Proofs_AP),
    proofsPp: num(row.Proofs_PP),
    proofsHc: num(row.Proofs_HC),
    proofsBat: num(row.Proofs_BAT),
    laxFirstSale: firstSale ? firstSale.slice(0, 10) : null,
    laxHighestNumberAllocated: num(row.LAX_Highest_Number_Allocated),
    laxAllocatedCol: num(row.LAX_Allocated_COL),
    laxAllocatedArt: num(row.LAX_Allocated_ART),
    laxAllocatedLax: num(row.LAX_Allocated_LAX),
    laxPriceFloorPence: pence(row.LAX_Price_Floor),
  };
}

export function toMigrationZohoLedger(row: Record<string, unknown>): MigrationZohoLedger | null {
  const id = lookupId(row.id);
  if (!id) return null;
  return {
    id,
    mirrorKey: text(row.LAX_Mirror_Key),
    linkedPrintProductGroup: lookupId(row.Linked_Print_Product_Group),
    totalEdition: num(row.Total_Edition),
    assignedToClient: num(row.Assigned_To_Client),
    assignedToArtist: num(row.Assigned_To_Artist),
    assignedToLax: num(row.Assigned_To_LAX),
    printSold: num(row.Print_Sold),
    heldForCollector: num(row.Held_For_Collector),
  };
}

/** A planned write as Zoho's API takes it: lookups as `{ id }`, a multi-select as its list. */
export function toCrmFields(write: ZohoWrite): Record<string, CrmFieldValue> {
  return Object.fromEntries(
    Object.entries(write).map(([field, value]) => [
      field,
      LOOKUPS.has(field) && typeof value === "string" ? { id: value } : value,
    ]),
  );
}

/** Reads every record of the catalogue modules with COQL; writes through the shared Zoho stack. */
export class CrmCatalogueMigrationZoho implements CatalogueMigrationZoho {
  constructor(private readonly gateway: CrmCoqlQuery & Pick<CrmGateway, "upsert" | "updateById">) {}

  printRuns(): Promise<MigrationZohoRun[]> {
    return this.all("Print_Products", MIGRATION_PRINT_RUN_FIELDS, toMigrationZohoRun);
  }

  ledgers(): Promise<MigrationZohoLedger[]> {
    return this.all("Edition_Ledgers", MIGRATION_LEDGER_FIELDS, toMigrationZohoLedger);
  }

  skus(): Promise<MigrationZohoSku[]> {
    return this.all("Print_SKUs", SKU_FIELDS, (row) => {
      const id = lookupId(row.id);
      return id
        ? {
            id,
            sku: text(row.SKU),
            linkedPrintProductGroup: lookupId(row.Linked_Print_Product_Group),
          }
        : null;
    });
  }

  async printRun(id: string): Promise<MigrationZohoRun | null> {
    const page = await this.gateway.queryCoql(
      `select ${MIGRATION_PRINT_RUN_FIELDS.join(", ")} from Print_Products where id = '${escapeCoqlString(id)}' limit 1`,
    );
    const row = page.rows[0];
    return row ? toMigrationZohoRun(row) : null;
  }

  async ledgerByKey(key: string): Promise<MigrationZohoLedger | null> {
    const page = await this.gateway.queryCoql(
      `select ${MIGRATION_LEDGER_FIELDS.join(", ")} from Edition_Ledgers where LAX_Mirror_Key = '${escapeCoqlString(key)}' limit 1`,
    );
    const row = page.rows[0];
    return row ? toMigrationZohoLedger(row) : null;
  }

  /** One run with LAX's sync as Zoho shows it (live sync only). */
  async liveRun(id: string): Promise<LiveZohoRun | null> {
    const page = await this.gateway.queryCoql(
      `select ${LIVE_PRINT_RUN_FIELDS.join(", ")} from Print_Products where id = '${escapeCoqlString(id)}' limit 1`,
    );
    const row = page.rows[0];
    return row ? toLiveZohoRun(row) : null;
  }

  /** A Product's stock code and LAX's sync as Zoho shows them (live sync only). */
  async liveProduct(id: string): Promise<LiveZohoProduct | null> {
    const page = await this.gateway.queryCoql(
      `select ${LIVE_PRODUCT_FIELDS.join(", ")} from Products where id = '${escapeCoqlString(id)}' limit 1`,
    );
    const row = page.rows[0];
    const found = row ? lookupId(row.id) : null;
    if (!row || !found) return null;
    return {
      id: found,
      stockCode: text(row.Reference_Stock_Code),
      laxSyncState: text(row.LAX_Sync_State),
      laxSyncIssue: text(row.LAX_Sync_Issue),
    };
  }

  /** Writes LAX-owned fields (`LAX_Sync_State`, `LAX_Sync_Issue`) to a Product. */
  async updateProduct(id: string, write: ZohoWrite): Promise<void> {
    const result = await this.gateway.updateById({
      module: "Products",
      recordId: id,
      fields: toCrmFields(write),
    });
    if (result.status !== "success") throw refused("Products", result.code, result.message);
  }

  async updatePrintRun(id: string, write: ZohoWrite): Promise<void> {
    const result = await this.gateway.updateById({
      module: "Print_Products",
      recordId: id,
      fields: toCrmFields(write),
    });
    if (result.status !== "success") throw refused("Print_Products", result.code, result.message);
  }

  async upsertPrintRun(write: ZohoWrite, key: "Print_Group_ID" | "LAX_Run_Ref"): Promise<string> {
    if (typeof write[key] !== "string") throw new Error(`print run written without ${key}`);
    return this.upsert("Print_Products", key, write);
  }

  upsertLedger(write: ZohoWrite): Promise<string> {
    if (typeof write.LAX_Mirror_Key !== "string") throw new Error("ledger written without its key");
    return this.upsert("Edition_Ledgers", "LAX_Mirror_Key", write);
  }

  private async upsert(
    module: "Print_Products" | "Edition_Ledgers",
    key: string,
    write: ZohoWrite,
  ): Promise<string> {
    const result = await this.gateway.upsert({
      module,
      fields: toCrmFields(write),
      duplicateCheckFields: [key],
    });
    if (result.status !== "success" || !result.recordId) {
      throw refused(module, result.code, result.message);
    }
    return result.recordId;
  }

  private async all<T>(
    module: "Print_Products" | "Edition_Ledgers" | "Print_SKUs",
    fields: readonly string[],
    map: (row: Record<string, unknown>) => T | null,
  ): Promise<T[]> {
    const records: T[] = [];
    let afterId: string | null = null;
    for (;;) {
      const page = await this.gateway.queryCoql(migrationPageQuery(module, fields, afterId));
      for (const row of page.rows) {
        const record = map(row);
        if (record !== null) records.push(record);
      }
      const last = lookupId(page.rows.at(-1)?.id);
      if (!page.moreRecords || !last || last === afterId) return records;
      afterId = last;
    }
  }
}
