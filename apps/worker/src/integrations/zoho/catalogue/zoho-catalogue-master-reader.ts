import type { CrmCoqlQuery } from "../../crm/crm-gateway.js";
import type { CatalogueArtist } from "../artwork/catalogue-product.js";
import { artistsQuery } from "../artwork/coql.js";
import { toCatalogueArtist } from "../artwork/to-catalogue-product.js";
import {
  CATALOGUE_COQL_PAGE_SIZE,
  type CatalogueModuleName,
  catalogueModifiedAtQuery,
  catalogueModifiedFromQuery,
  catalogueRecordByIdQuery,
  printProductsScopeProbeQuery,
  runsOfOriginalQuery,
} from "./catalogue-coql.js";
import type {
  CatalogueOriginal,
  CataloguePrintRun,
  CatalogueSiblingRun,
} from "./catalogue-records.js";
import {
  toCatalogueOriginal,
  toCataloguePrintRun,
  toCatalogueSiblingRun,
} from "./to-catalogue-records.js";

/** Reads the catalogue from Zoho. The sync depends on this, never on Zoho's API. */
export interface ZohoCatalogueMasterReader {
  /** One record by Zoho id, or null when Zoho no longer has it. */
  fetchPrintRun(id: string): Promise<CataloguePrintRun | null>;
  fetchOriginal(id: string): Promise<CatalogueOriginal | null>;
  /**
   * Pages of records modified at or after a time, oldest first; null reads every record. Every
   * record version (id and Modified_Time) in range is returned once, even when records are saved
   * while the pages are read; a record saved again comes back with its newer time.
   */
  printRunsModifiedSince(since: Date | null): AsyncGenerator<CataloguePrintRun[]>;
  originalsModifiedSince(since: Date | null): AsyncGenerator<CatalogueOriginal[]>;
  /** Every `Print_Products` record linked to an original. */
  runsOfOriginal(originalId: string): Promise<CatalogueSiblingRun[]>;
  /** Reads one `Print_Products` id; throws what Zoho answered when the token may not. */
  probePrintProducts(): Promise<void>;
}

/** Zoho refuses offsets beyond this; only a single second with more records than this stops a read. */
const MAX_COQL_OFFSET = 2_000;
/** Notices reuse the artist directory for this long, so a burst of saves reads it once. */
const ARTISTS_TTL_MS = 15 * 60_000;

/** Reads `Products` (with `Collection_Code`) and `Print_Products` with COQL, read-only. */
export class CoqlZohoCatalogueMasterReader implements ZohoCatalogueMasterReader {
  private artists: { map: Map<string, CatalogueArtist>; loadedAt: number } | null = null;

  constructor(
    private readonly coql: CrmCoqlQuery,
    private readonly nowMs: () => number = Date.now,
  ) {}

  async fetchPrintRun(id: string): Promise<CataloguePrintRun | null> {
    const page = await this.coql.queryCoql(catalogueRecordByIdQuery("Print_Products", id));
    const row = page.rows[0];
    return row ? toCataloguePrintRun(row) : null;
  }

  async fetchOriginal(id: string): Promise<CatalogueOriginal | null> {
    const artists = await this.loadArtists();
    const page = await this.coql.queryCoql(catalogueRecordByIdQuery("Products", id));
    const row = page.rows[0];
    return row ? toCatalogueOriginal(row, artists) : null;
  }

  printRunsModifiedSince(since: Date | null): AsyncGenerator<CataloguePrintRun[]> {
    return this.pages("Print_Products", since, async () => toCataloguePrintRun);
  }

  async *originalsModifiedSince(since: Date | null): AsyncGenerator<CatalogueOriginal[]> {
    // A pass reads the directory once, fresh, so an artist added since the last pass is known.
    this.artists = null;
    yield* this.pages("Products", since, async () => {
      const artists = await this.loadArtists();
      return (row: Record<string, unknown>) => toCatalogueOriginal(row, artists);
    });
  }

  async runsOfOriginal(originalId: string): Promise<CatalogueSiblingRun[]> {
    const page = await this.coql.queryCoql(runsOfOriginalQuery(originalId));
    return page.rows
      .map((row) => toCatalogueSiblingRun(row))
      .filter((run): run is CatalogueSiblingRun => run !== null);
  }

  async probePrintProducts(): Promise<void> {
    await this.coql.queryCoql(printProductsScopeProbeQuery());
  }

  private async *pages<T extends { id: string; modifiedAt: Date | null }>(
    module: CatalogueModuleName,
    since: Date | null,
    mapper: () => Promise<(row: Record<string, unknown>) => T | null>,
  ): AsyncGenerator<T[]> {
    const toRecord = await mapper();
    // Record versions already returned: keyed paging reads the boundary second again.
    const seen = new Set<string>();
    const fresh = (rows: readonly Record<string, unknown>[]): T[] => {
      const records: T[] = [];
      for (const row of rows) {
        const record = toRecord(row);
        if (!record) continue;
        const key = `${record.id}|${record.modifiedAt?.getTime() ?? "none"}`;
        if (seen.has(key)) continue;
        seen.add(key);
        records.push(record);
      }
      return records;
    };

    let cursor: Date | null = since;
    let comparison: ">=" | ">" = ">=";
    for (;;) {
      const page = await this.coql.queryCoql(
        catalogueModifiedFromQuery(module, cursor, comparison),
      );
      const records = fresh(page.rows);
      if (records.length > 0) yield records;
      if (!page.moreRecords) return;

      const reached = rowTime(page.rows.at(-1));
      if (reached && (!cursor || reached.getTime() > cursor.getTime())) {
        // Next page from the last second reached, inclusive: its other records come back too.
        cursor = reached;
        comparison = ">=";
        continue;
      }
      // A whole page in one second: read the rest of that second by id, then move past it.
      if (!reached) throw new Error("zoho_catalogue_read_cannot_advance");
      for (let offset = CATALOGUE_COQL_PAGE_SIZE; ; offset += CATALOGUE_COQL_PAGE_SIZE) {
        if (offset >= MAX_COQL_OFFSET) throw new Error("zoho_catalogue_read_cannot_advance");
        const tie = await this.coql.queryCoql(catalogueModifiedAtQuery(module, reached, offset));
        const tied = fresh(tie.rows);
        if (tied.length > 0) yield tied;
        if (!tie.moreRecords) break;
      }
      cursor = reached;
      comparison = ">";
    }
  }

  private async loadArtists(): Promise<Map<string, CatalogueArtist>> {
    if (this.artists && this.nowMs() - this.artists.loadedAt < ARTISTS_TTL_MS) {
      return this.artists.map;
    }
    const artists = new Map<string, CatalogueArtist>();
    for (let offset = 0; ; offset += CATALOGUE_COQL_PAGE_SIZE) {
      const page = await this.coql.queryCoql(artistsQuery(offset));
      for (const row of page.rows) {
        const artist = toCatalogueArtist(row);
        if (artist) artists.set(artist.id, artist);
      }
      if (!page.moreRecords || offset + CATALOGUE_COQL_PAGE_SIZE >= MAX_COQL_OFFSET) break;
    }
    this.artists = { map: artists, loadedAt: this.nowMs() };
    return artists;
  }
}

/** A COQL row's Modified_Time, or null when it has none Zoho could have sorted by. */
function rowTime(row: Record<string, unknown> | undefined): Date | null {
  const value = row?.Modified_Time;
  if (typeof value !== "string") return null;
  const at = new Date(value);
  return Number.isNaN(at.getTime()) ? null : at;
}
