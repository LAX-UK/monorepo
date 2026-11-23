import type {
  MigrationZohoLedger,
  MigrationZohoRun,
  ZohoWrite,
} from "@auction/artwork-register-contracts";
import type { CrmCoqlQuery, CrmFieldValue, CrmGateway } from "../../../crm/crm-gateway.js";
import { escapeCoqlString } from "../../artwork/coql.js";
import { refused } from "../../fulfilment/zoho-print-modules.js";
import { CATALOGUE_COQL_PAGE_SIZE } from "../catalogue-coql.js";
import { zohoValue } from "../to-catalogue-records.js";
import type { CatalogueMigrationZoho, MigrationZohoSku } from "./migration-ports.js";

const { text, lookupId, pick, num, many, pence } = zohoValue;

/** Every `Print_Products` field the migration compares or writes (design 1.3). */
export const MIGRATION_PRINT_RUN_FIELDS = [
  "id",
  "Name",
  "Linked_Original_Artwork",
  "Run_Role",
  "Main_Print_Run",
  "Edition_Type",
  "Total_Edition_Quantity",
  "Collector_Allocation",
  "Artist_Allocation",
  "LAX_Allocation",
  "Open_Ratio_Collector",
  "Open_Ratio_Artist",
  "Open_Ratio_LAX",
  "Print_Size",
  "Print_Paper",
  "Frames_Offered",
  "Base_Price",
  "Proofs_AP",
  "Proofs_PP",
  "Proofs_HC",
  "Proofs_BAT",
  "Print_Group_ID",
  "LAX_Run_Ref",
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

export function toMigrationZohoRun(row: Record<string, unknown>): MigrationZohoRun | null {
  const id = lookupId(row.id);
  if (!id) return null;
  const firstSale = text(row.LAX_First_Sale);
  return {
    id,
    name: text(row.Name),
    linkedOriginalArtwork: lookupId(row.Linked_Original_Artwork),
    runRole: pick(row.Run_Role),
    mainPrintRun: lookupId(row.Main_Print_Run),
    editionType: pick(row.Edition_Type),
    totalEditionQuantity: num(row.Total_Edition_Quantity),
    collectorAllocation: num(row.Collector_Allocation),
    artistAllocation: num(row.Artist_Allocation),
    laxAllocation: num(row.LAX_Allocation),
    openRatioCollector: num(row.Open_Ratio_Collector),
    openRatioArtist: num(row.Open_Ratio_Artist),
    openRatioLax: num(row.Open_Ratio_LAX),
    printSize: pick(row.Print_Size),
    printPaper: pick(row.Print_Paper),
    framesOffered: many(row.Frames_Offered),
    basePricePence: pence(row.Base_Price),
    proofsAp: num(row.Proofs_AP),
    proofsPp: num(row.Proofs_PP),
    proofsHc: num(row.Proofs_HC),
    proofsBat: num(row.Proofs_BAT),
    printGroupId: text(row.Print_Group_ID),
    runRef: text(row.LAX_Run_Ref),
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
