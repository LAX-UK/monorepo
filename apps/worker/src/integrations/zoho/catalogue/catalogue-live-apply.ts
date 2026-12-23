import {
  type ArtworkRegisterEntry,
  type CatalogueHold,
  type HoldWaitsFor,
  LAX_SYNC_STATES,
  type PrintCatalogueApplyAnswer,
  type PrintCatalogueApplyRequest,
  type ZohoWrite,
  bidItemArtist,
  isBidItemType,
  itemTypeFromZoho,
  laxShopRefusedHold,
  laxSyncIssue,
  ledgerMirrorKey,
  liveLedgerWrite,
  liveRunWriteBack,
  makerSegment,
  printCatalogueFieldsOf,
  printCodeForOriginal,
  runRoleFromZoho,
} from "@auction/artwork-register-contracts";
import type {
  IArtworkRegisterRepository,
  IZohoCatalogueHoldStore,
  IZohoListingLock,
  ZohoCatalogueHoldCloser,
  ZohoCatalogueOutcomeInput,
} from "@auction/persistence/interfaces";
import type { Logger } from "pino";
import { zohoPriceText } from "../artwork/assess-product.js";
import { type CatalogueBidProduct, bidItemFields, newBidItemFacts } from "./assess-bid-item.js";
import type { CatalogueOriginal, CataloguePrintRun } from "./catalogue-records.js";
import type { LiveZohoProduct, LiveZohoRun } from "./migration/crm-catalogue-migration-zoho.js";
import type {
  CatalogueMigrationLaxReader,
  CatalogueMigrationZoho,
} from "./migration/migration-ports.js";
import type { PrintRunLaxFactsReader, PrintRunListing } from "./print-run-lax-facts.js";

/**
 * The LAX-side re-check hook (design 3.3): a LAX change that can clear holds asks for the records
 * whose holds wait for it to be checked again, without a Zoho edit. Asynchronous (a queued job), so
 * the change that calls it never waits for Zoho.
 */
export interface CatalogueRecheckHook {
  request(input: { waitsFor: readonly HoldWaitsFor[]; scopeRef?: string | null }): Promise<void>;
}

export const NO_RECHECK: CatalogueRecheckHook = { request: async () => {} };

/** LAX Shop's apply over the inventory machine route (`PRINT_CATALOGUE_APPLY_SUBROUTE`). */
export interface PrintCatalogueShop {
  apply(request: PrintCatalogueApplyRequest): Promise<PrintCatalogueApplyAnswer>;
}

/** The Zoho side of the live sync: the migration's keyed writes and the live reads. */
export type CatalogueLiveZoho = Pick<
  CatalogueMigrationZoho,
  "updatePrintRun" | "upsertLedger" | "ledgerByKey"
> & {
  liveRun(id: string): Promise<LiveZohoRun | null>;
  liveProduct(id: string): Promise<LiveZohoProduct | null>;
  updateProduct(id: string, write: ZohoWrite): Promise<void>;
};

export type CatalogueLiveDeps = {
  zoho: CatalogueLiveZoho;
  shop: PrintCatalogueShop;
  lax: Pick<CatalogueMigrationLaxReader, "run">;
  listings: Pick<PrintRunLaxFactsReader, "listingFor">;
  register: Pick<
    IArtworkRegisterRepository,
    | "issue"
    | "issuePrintGroup"
    | "findByZohoProductId"
    | "applyZohoChange"
    | "applyRestrictedMaterialFromZoho"
  >;
  holds: IZohoCatalogueHoldStore;
  /**
   * The `zoho_listing:{registerId}` lock every Zoho Products writer takes (the artwork write-back,
   * the Status sync): an original's `LAX_Sync_*` write is read, compared and written under it.
   */
  productLock: Pick<IZohoListingLock, "withLock">;
  recheck: CatalogueRecheckHook;
  log: Pick<Logger, "info" | "warn">;
  now?: () => Date;
};

/** What LAX already holds for a run, as the assessment read it. */
export type LiveRunContext = {
  original: ArtworkRegisterEntry | null;
  printRow: ArtworkRegisterEntry | null;
  listing: PrintRunListing | null;
};

/** The writes one record's apply made, for the outcome and the "a full pass changes nothing" check. */
export type LiveWrites = {
  registerRow: string | null;
  shop: PrintCatalogueApplyAnswer["outcome"] | null;
  shopChanged: string[];
  ledger: ZohoWrite | null;
  writeBack: ZohoWrite | null;
  stockCodeIssued: string | null;
  holdsOpened: number;
  holdsClosed: number;
};

const NO_WRITES: LiveWrites = {
  registerRow: null,
  shop: null,
  shopChanged: [],
  ledger: null,
  writeBack: null,
  stockCodeIssued: null,
  holdsOpened: 0,
  holdsClosed: 0,
};

/** How many things a record's apply changed; 0 means the pass found it in step. */
export function writeCount(writes: LiveWrites): number {
  return (
    (writes.registerRow ? 1 : 0) +
    (writes.shop === "created" || writes.shop === "applied" ? 1 : 0) +
    (writes.ledger ? 1 : 0) +
    (writes.writeBack ? 1 : 0) +
    (writes.stockCodeIssued ? 1 : 0) +
    writes.holdsOpened +
    writes.holdsClosed
  );
}

/** The Zoho field a LAX Shop refusal is shown against. */
const REFUSAL_FIELD: Record<string, string> = {
  run_fixed_after_offer: "Total_Edition_Quantity",
  run_invalid: "Edition_Type",
  original_listing_missing: "Linked_Original_Artwork",
  main_listing_missing: "Main_Print_Run",
};

/**
 * The live half of the catalogue-master inbound sync (design 2.1, 2.2, 3.3; PR 3b). It carries out
 * what the pure assessment decided, for one record, under that record's lock:
 *
 * - **Held**: the holds are stored (one per field, reason and value), nothing is applied, and Zoho
 *   shows `LAX_Sync_State` = Held with every reason in `LAX_Sync_Issue`.
 * - **Print run applied**: the main run's register `LAX-PRT` row is issued (keyed to the record),
 *   LAX Shop's listing made to match (LAX Shop's own rules decide; a refusal becomes a hold), its
 *   `Edition_Ledgers` record kept by the migration's own plan, and the LAX-owned fields written
 *   back (`Print_Group_ID` and `LAX_Run_Ref` once, the `LAX_*` limits, `LAX_Sync_State` Applied).
 * - **Original created**: LAX issues the stock code (`issue`, serialised per series); the register
 *   write publishes `stock_code_assigned` in the same transaction, which the artwork write-back
 *   sends to Zoho and retries until it lands. Until then Zoho shows `Waiting for LAX`. Runs waiting
 *   for this original are re-checked.
 *
 * Every write is compared first, so applying a record already in step writes nothing, and a pass
 * that stopped part-way is finished by the next one (each step is keyed or by id).
 */
export class CatalogueLiveApply {
  private readonly now: () => Date;

  constructor(private readonly deps: CatalogueLiveDeps) {
    this.now = deps.now ?? (() => new Date());
  }

  async applyRun(
    run: CataloguePrintRun,
    assessed: ZohoCatalogueOutcomeInput,
    ctx: LiveRunContext,
    closedBy: ZohoCatalogueHoldCloser,
  ): Promise<ZohoCatalogueOutcomeInput> {
    if (assessed.outcome === "skipped" || assessed.outcome === "stale") return assessed;
    const zoho = await this.deps.zoho.liveRun(run.id);
    if (!zoho) return { ...assessed, outcome: "skipped", reason: "not_found_in_zoho" };
    if (assessed.outcome === "hold") {
      return this.holdRun(run, zoho, assessed, assessed.holds as CatalogueHold[], closedBy);
    }

    const role = runRoleFromZoho(run.runRole);
    const original = ctx.original;
    const runRef = assessed.code;
    if (!role || !original || !runRef || !run.linkedOriginalArtwork) {
      return { ...assessed, outcome: "skipped", reason: "run_not_readable" };
    }
    const printGroupId = printCodeForOriginal(original.stockCode);
    const writes: LiveWrites = { ...NO_WRITES };

    if (role === "main" && !ctx.printRow) {
      const issued = await this.deps.register.issuePrintGroup(
        original.id,
        {
          zohoProductId: run.id,
          title: run.name ?? original.title,
          medium: original.medium,
          dimensions: original.dimensions,
          year: original.year,
          imageRefs: [],
          catalogueStatus: null,
        },
        "system",
        this.now(),
      );
      if (!issued.ok && issued.reason !== "print_group_exists") {
        return {
          ...assessed,
          outcome: "skipped",
          reason: `register_refused_${issued.reason}`,
          detail: { ...assessed.detail, registerMessage: issued.message },
        };
      }
      if (issued.ok) writes.registerRow = issued.entry.stockCode;
    }

    const fields = printCatalogueFieldsOf(
      {
        ...run,
        proofs: { ap: zoho.proofsAp, pp: zoho.proofsPp, hc: zoho.proofsHc, bat: zoho.proofsBat },
      },
      original.title,
    );
    if (!fields) return { ...assessed, outcome: "skipped", reason: "run_not_readable" };
    const mainListing =
      role === "companion"
        ? await this.deps.listings.listingFor({
            originalZohoId: run.linkedOriginalArtwork,
            role: "main",
            printSize: null,
            printPaper: null,
          })
        : null;
    const answer = await this.deps.shop.apply({
      zohoRecordId: run.id,
      role,
      listingArtworkId: ctx.listing?.artworkId ?? null,
      originalZohoId: run.linkedOriginalArtwork,
      mainListingArtworkId: mainListing?.artworkId ?? null,
      fields: fields.fields,
      reason: "zoho_master",
      createIfMissing: true,
    });
    writes.shop = answer.outcome;
    writes.shopChanged = answer.changed;
    if (answer.outcome === "refused" || !answer.listingArtworkId) {
      const hold = laxShopRefusedHold({
        field: REFUSAL_FIELD[answer.refusal?.code ?? ""] ?? "record",
        zohoValue: answer.refusal?.code ?? "refused",
        laxValue: null,
        message: answer.refusal?.message ?? "LAX Shop refused the change.",
      });
      return this.holdRun(
        run,
        zoho,
        { ...assessed, outcome: "hold", reason: "lax_shop_refused", holds: [{ ...hold }] },
        [hold],
        closedBy,
        writes,
      );
    }

    const lax = await this.deps.lax.run(answer.listingArtworkId);
    const ledgerKey =
      role === "main" ? ledgerMirrorKey({ role, printGroupId }) : ledgerMirrorKey({ role, runRef });
    if (lax) {
      const ledger = await this.deps.zoho.ledgerByKey(ledgerKey);
      const plan = liveLedgerWrite(lax, ledgerKey, run.id, ledger);
      if (plan.write) {
        await this.deps.zoho.upsertLedger({ ...plan.write, LAX_Mirror_Key: ledgerKey });
        writes.ledger = plan.write;
      }
    }

    const reconciled = await this.deps.holds.reconcile({
      module: "Print_Products",
      zohoRecordId: run.id,
      holds: [],
      scopeRef: run.linkedOriginalArtwork,
      zohoModifiedAt: run.modifiedAt,
      closedBy,
      at: this.now(),
    });
    writes.holdsClosed = reconciled.closed;

    const writeBack = liveRunWriteBack({
      lax,
      zoho,
      ids: { printGroupId, runRef },
      syncState: LAX_SYNC_STATES.applied,
      syncIssue: "",
    });
    if (writeBack) {
      await this.deps.zoho.updatePrintRun(run.id, writeBack);
      writes.writeBack = writeBack;
    }
    return this.liveOutcome(assessed, writes, { listingArtworkId: answer.listingArtworkId });
  }

  private async holdRun(
    run: CataloguePrintRun,
    zoho: LiveZohoRun,
    assessed: ZohoCatalogueOutcomeInput,
    holds: readonly CatalogueHold[],
    closedBy: ZohoCatalogueHoldCloser,
    writes: LiveWrites = { ...NO_WRITES },
  ): Promise<ZohoCatalogueOutcomeInput> {
    const reconciled = await this.deps.holds.reconcile({
      module: "Print_Products",
      zohoRecordId: run.id,
      holds,
      scopeRef: run.linkedOriginalArtwork,
      zohoModifiedAt: run.modifiedAt,
      closedBy,
      at: this.now(),
    });
    const all = reconciled.open as CatalogueHold[];
    const writeBack = liveRunWriteBack({
      lax: null,
      zoho,
      ids: null,
      syncState: LAX_SYNC_STATES.held,
      syncIssue: laxSyncIssue(all),
    });
    if (writeBack) await this.deps.zoho.updatePrintRun(run.id, writeBack);
    return this.liveOutcome(assessed, {
      ...writes,
      writeBack,
      holdsOpened: reconciled.opened,
      holdsClosed: reconciled.closed,
    });
  }

  async applyOriginal(
    product: CatalogueOriginal,
    assessed: ZohoCatalogueOutcomeInput,
    ctx: { existing: ArtworkRegisterEntry | null; artistCode: string | null },
    closedBy: ZohoCatalogueHoldCloser,
  ): Promise<ZohoCatalogueOutcomeInput> {
    if (assessed.outcome === "skipped") return assessed;
    const writes: LiveWrites = { ...NO_WRITES };
    const holds = assessed.outcome === "hold" ? (assessed.holds as CatalogueHold[]) : [];
    const reconciled = await this.deps.holds.reconcile({
      module: "Products",
      zohoRecordId: product.id,
      holds,
      scopeRef: null,
      zohoModifiedAt: product.modifiedAt,
      closedBy,
      at: this.now(),
    });
    writes.holdsOpened = reconciled.opened;
    writes.holdsClosed = reconciled.closed;

    let existing = ctx.existing;
    if (assessed.outcome === "create" && !existing && ctx.artistCode && product.artist) {
      const issued = await this.deps.register.issue(
        "original",
        {
          zohoProductId: product.id,
          title: product.title ?? "",
          artist: {
            zohoArtistId: product.artist.id,
            name: product.artist.name,
            code: ctx.artistCode,
          },
          medium: product.medium,
          dimensions: product.dimensions,
          year: product.year,
          imageRefs: [],
          catalogueStatus: product.status,
          zohoPrice: zohoPriceText(product.unitPrice),
          zohoModifiedAt: product.modifiedAt,
          collectionCode: product.collectionCode ?? "",
        },
        "system",
        this.now(),
      );
      if (issued.ok) {
        existing = issued.entry;
        writes.stockCodeIssued = issued.entry.stockCode;
        // Print runs waiting for this original are checked again (flow 2.1, 3.3).
        await this.deps.recheck.request({
          waitsFor: ["original_in_register"],
          scopeRef: product.id,
        });
      } else if (issued.reason === "duplicate_zoho_product") {
        existing = await this.deps.register.findByZohoProductId(product.id);
      } else {
        return {
          ...assessed,
          outcome: "skipped",
          reason: `register_refused_${issued.reason}`,
          detail: { ...assessed.detail, registerMessage: issued.message },
        };
      }
    }

    const open = reconciled.open as CatalogueHold[];
    const write = existing
      ? await this.deps.productLock.withLock([existing.id], () =>
          this.writeOriginalState(product.id, existing, open),
        )
      : await this.writeOriginalState(product.id, existing, open);
    if (write === undefined) return this.liveOutcome(assessed, writes);
    if (write) writes.writeBack = write;
    return this.liveOutcome(
      writes.stockCodeIssued
        ? { ...assessed, code: writes.stockCodeIssued, reason: "stock_code_issued" }
        : assessed,
      writes,
    );
  }

  /**
   * A Bid item (PR 5): the holds are stored (restricted material included, which does not stop
   * the record); a new item gets its `LAX-OBJ` code from `issue` (serialised per category and
   * maker, written back by the artwork write-back as for originals); an item already registered
   * takes Zoho's changed fields through `applyZohoChange`, which also drops a restricted-material
   * clearance when the value changes. Zoho then shows `LAX_Sync_State` and `LAX_Sync_Issue`.
   */
  async applyBidItem(
    product: CatalogueBidProduct,
    assessed: ZohoCatalogueOutcomeInput,
    ctx: { existing: ArtworkRegisterEntry | null },
    closedBy: ZohoCatalogueHoldCloser,
  ): Promise<ZohoCatalogueOutcomeInput> {
    if (assessed.outcome === "skipped" || assessed.outcome === "stale") return assessed;
    const writes: LiveWrites = { ...NO_WRITES };
    const reconciled = await this.deps.holds.reconcile({
      module: "Products",
      zohoRecordId: product.id,
      holds: assessed.holds as CatalogueHold[],
      scopeRef: null,
      zohoModifiedAt: product.modifiedAt,
      closedBy,
      at: this.now(),
    });
    writes.holdsOpened = reconciled.opened;
    writes.holdsClosed = reconciled.closed;

    let existing = ctx.existing;
    const itemType = itemTypeFromZoho(product.bid.itemType);
    if (assessed.outcome === "hold" && existing?.kind === "object" && product.modifiedAt) {
      // Held records apply nothing, except Restricted_Material: a value Zoho changed must reach the
      // register (and drop a clearance for the old value) whatever else holds the record, so no
      // offer path or clearance reads a stale value (CITES).
      const material = await this.deps.register.applyRestrictedMaterialFromZoho(
        {
          zohoProductId: product.id,
          value: product.bid.restrictedMaterial,
          modifiedAt: product.modifiedAt,
        },
        this.now(),
      );
      if (material.status === "applied") {
        existing = material.entry;
        writes.registerRow = "restrictedMaterial";
      }
    }
    if (assessed.outcome !== "hold" && itemType !== null && isBidItemType(itemType)) {
      if (!existing && assessed.outcome === "create" && product.title) {
        const issued = await this.deps.register.issue(
          "object",
          {
            zohoProductId: product.id,
            title: product.title,
            artist: bidItemArtist(itemType, product.bid.maker),
            medium: null,
            dimensions: product.dimensions,
            year: product.year,
            imageRefs: [],
            catalogueStatus: product.status,
            zohoPrice: zohoPriceText(product.unitPrice),
            zohoModifiedAt: product.modifiedAt,
            bidItem: newBidItemFacts(product, itemType),
            collectionCode: makerSegment(product.bid.makerCode),
          },
          "system",
          this.now(),
        );
        if (issued.ok) {
          existing = issued.entry;
          writes.stockCodeIssued = issued.entry.stockCode;
        } else if (issued.reason === "duplicate_zoho_product") {
          existing = await this.deps.register.findByZohoProductId(product.id);
        } else {
          return {
            ...assessed,
            outcome: "skipped",
            reason: `register_refused_${issued.reason}`,
            detail: { ...assessed.detail, registerMessage: issued.message },
          };
        }
      } else if (existing && assessed.outcome === "update" && product.modifiedAt) {
        const applied = await this.deps.register.applyZohoChange(
          {
            zohoProductId: product.id,
            modifiedAt: product.modifiedAt,
            fields: bidItemFields(product, itemType),
          },
          this.now(),
        );
        if (applied.status === "applied") {
          existing = applied.entry;
          if (applied.applied.length > 0) writes.registerRow = applied.applied.join(",");
        }
      }
    }

    const open = reconciled.open as CatalogueHold[];
    const write = existing
      ? await this.deps.productLock.withLock([existing.id], () =>
          this.writeOriginalState(product.id, existing, open),
        )
      : await this.writeOriginalState(product.id, existing, open);
    if (write === undefined) return this.liveOutcome(assessed, writes);
    if (write) writes.writeBack = write;
    return this.liveOutcome(
      writes.stockCodeIssued
        ? { ...assessed, code: writes.stockCodeIssued, reason: "stock_code_issued" }
        : assessed,
      writes,
    );
  }

  /**
   * Shows the original's state in Zoho (`LAX_Sync_State`, `LAX_Sync_Issue`), compared first: the
   * write made, null when Zoho already showed it, undefined when Zoho no longer has the Product.
   */
  private async writeOriginalState(
    productId: string,
    existing: ArtworkRegisterEntry | null,
    open: CatalogueHold[],
  ): Promise<ZohoWrite | null | undefined> {
    const shown = await this.deps.zoho.liveProduct(productId);
    if (!shown) return undefined;
    // Until the stock code is in Zoho (the write-back sends it), Zoho shows Waiting for LAX.
    const codeInZoho = existing !== null && shown.stockCode === existing.stockCode;
    const state =
      open.length > 0
        ? LAX_SYNC_STATES.held
        : codeInZoho
          ? LAX_SYNC_STATES.applied
          : LAX_SYNC_STATES.waiting;
    const write: ZohoWrite = {};
    if ((shown.laxSyncState ?? null) !== state) write.LAX_Sync_State = state;
    const issue = open.length > 0 ? laxSyncIssue(open) : null;
    if ((shown.laxSyncIssue || null) !== issue) write.LAX_Sync_Issue = issue;
    if (Object.keys(write).length === 0) return null;
    await this.deps.zoho.updateProduct(productId, write);
    return write;
  }

  private liveOutcome(
    assessed: ZohoCatalogueOutcomeInput,
    writes: LiveWrites,
    extra: Record<string, unknown> = {},
  ): ZohoCatalogueOutcomeInput {
    return {
      ...assessed,
      detail: { ...assessed.detail, ...extra, live: { ...writes, writes: writeCount(writes) } },
    };
  }
}
