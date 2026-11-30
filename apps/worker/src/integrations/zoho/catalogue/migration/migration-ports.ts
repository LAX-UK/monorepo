import type {
  MigrationLaxRun,
  MigrationZohoLedger,
  MigrationZohoRun,
  ZohoWrite,
} from "@auction/artwork-register-contracts";

/** A LAX print run with what the apply needs to link it in the register. */
export type MigrationLaxRunFacts = MigrationLaxRun & {
  /** The original's register entry, when it is an original in the register. */
  originalRegisterId: string | null;
  /** The listing's catalogue facts, copied onto a new register `LAX-PRT` row. */
  medium: string | null;
  dimensions: string | null;
  year: number | null;
};

/** A print sold in LAX, as its SKU, or why no SKU can be worked out for it. */
export type MigrationSoldSku = { sku: string } | { sku: null; reason: string };

/** What LAX holds, read once per run of the script. Reads only. */
export interface CatalogueMigrationLaxReader {
  /** Every main and companion print run made from an original, oldest listing first. */
  runs(): Promise<MigrationLaxRunFacts[]>;
  /** One run by its listing, read as `runs` reads it (the live sync's write-back reads it). */
  run(artworkId: string): Promise<MigrationLaxRunFacts | null>;
  /** The SKUs of the run's prints sold on paid, unreleased orders, under its print group. */
  soldSkus(artworkId: string, printGroupId: string): Promise<MigrationSoldSku[]>;
}

/** A `Print_SKUs` record. */
export type MigrationZohoSku = {
  id: string;
  sku: string | null;
  linkedPrintProductGroup: string | null;
};

/** The Zoho side of the migration. Reads every record of the three modules; writes by key or id. */
export interface CatalogueMigrationZoho {
  printRuns(): Promise<MigrationZohoRun[]>;
  ledgers(): Promise<MigrationZohoLedger[]>;
  skus(): Promise<MigrationZohoSku[]>;
  /** One `Print_Products` record, or null when Zoho no longer has it. */
  printRun(id: string): Promise<MigrationZohoRun | null>;
  /** One `Edition_Ledgers` record by its mirror key, or null. */
  ledgerByKey(key: string): Promise<MigrationZohoLedger | null>;
  /** Writes the fields to a record LAX matched. */
  updatePrintRun(id: string, write: ZohoWrite): Promise<void>;
  /** Creates (or, run again, finds and updates) a record by its unique key; returns its id. */
  upsertPrintRun(write: ZohoWrite, key: "Print_Group_ID" | "LAX_Run_Ref"): Promise<string>;
  /** Creates or updates a ledger by `LAX_Mirror_Key`; returns its id. */
  upsertLedger(write: ZohoWrite): Promise<string>;
}
