import type { SaleLotTally } from "@auction/domain";
import type { ISaleRepository } from "@auction/persistence/interfaces";
import type { Lot, Sale, StaffRoles, WithdrawnLotView } from "@auction/types";
import type {
  CreateNestedLotForSaleInput,
  CreateSaleInput as ValidatorCreateSale,
} from "@auction/validators";
import type { Result } from "neverthrow";
import type { LotAttachedToSalePayload } from "../../domain/lot-events.js";
import type { AuthzError, LotError } from "../../lib/errors.js";
import type { presentSaleAdminImages } from "../../lib/media-presenters.js";
import type { ReadableAnyLot, ReadableLot } from "../../lib/public-lot-parties.js";
import type { UseSalePremiumOutcome } from "../sale/sale-lot-premium.js";
import type { UpdateSaleBody } from "../sale/sale-update-draft.js";
import type { SalePublishOptions } from "./sale-publish.js";

/**
 * A catalogue row for a sale read: the lot as stored for staff; for everyone else its public view
 * (no reserve amount) or, when withdrawn, the lot reduced to its identity.
 */
export type PublicCatalogueLot = ReadableAnyLot | WithdrawnLotView;

export interface ISaleReadService {
  getById(id: string): Promise<Sale | null>;

  /** Sale row plus its computed ATG/LAX selling platform, for public catalogue visibility checks. */
  getByIdForPublicCatalog(id: string): Promise<Sale | null>;

  findByIds(ids: string[]): Promise<Sale[]>;

  getByIdWithLots(id: string): Promise<{ sale: Sale; lots: Lot[] } | null>;

  getSaleDetailForCatalogAdmin(saleId: string): Promise<{
    data: { sale: Awaited<ReturnType<typeof presentSaleAdminImages>>; lots: Lot[] };
  } | null>;

  getSaleDetailForPublicApi(
    saleId: string,
    viewerUserId: string | undefined,
    viewer?: { role?: string | undefined; staffRoles?: StaffRoles | undefined },
  ): Promise<{
    data: {
      sale: Sale;
      lots: PublicCatalogueLot[];
      viewer: { isFollowing: boolean };
      /** Lots open for bidding now, counted in the database; set for a live sale only. */
      openLotCount?: number;
      lotTally?: SaleLotTally;
    };
  } | null>;

  listSalesForPublicApi(
    filter: Parameters<ISaleRepository["list"]>[0],
    viewer?: { role?: string | undefined; staffRoles?: StaffRoles | undefined },
  ): Promise<{ data: { sale: Sale; lots: ReadableLot[] }[] }>;

  listSaleLotsPageForPublicApi(
    saleId: string,
    opts: { limit: number; offset: number; sort?: "lot" | "priceAsc" | "priceDesc" | "endingAsc" },
    viewer?: { role?: string | undefined; staffRoles?: StaffRoles | undefined },
  ): Promise<{
    data: {
      items: PublicCatalogueLot[];
      total: number;
      limit: number;
      offset: number;
      sort: typeof opts.sort;
    };
  } | null>;

  listLotsPage(
    saleId: string,
    opts: { limit: number; offset: number; sort?: "lot" | "priceAsc" | "priceDesc" | "endingAsc" },
  ): Promise<{ items: Lot[]; total: number } | null>;

  list(filter: Parameters<ISaleRepository["list"]>[0]): Promise<{ sale: Sale; lots: Lot[] }[]>;
}

export interface ISaleWriteService {
  create(adminId: string, input: ValidatorCreateSale): Promise<Sale>;

  updateDraft(
    userRole: string,
    saleId: string,
    patch: UpdateSaleBody,
    userStaffRoles?: StaffRoles | undefined,
    /** The staff member changing the sale; recorded when the test setting changes. */
    actorUserId?: string | undefined,
  ): Promise<Result<Sale, LotError | AuthzError>>;
}

export interface ISaleLifecycleService {
  publish(
    userId: string,
    userRole: string,
    saleId: string,
    userStaffRoles?: StaffRoles | undefined,
    options?: SalePublishOptions,
  ): Promise<Result<{ sale: Sale; lots: Lot[] }, LotError | AuthzError>>;

  unpublish(
    userId: string,
    userRole: string,
    saleId: string,
    userStaffRoles?: StaffRoles | undefined,
  ): Promise<Result<Sale, LotError | AuthzError>>;

  cancel(
    userId: string,
    userRole: string,
    saleId: string,
    userStaffRoles?: StaffRoles | undefined,
  ): Promise<Result<Sale, LotError | AuthzError>>;
}

export interface ISaleLotMembershipService {
  addLot(
    userRole: string,
    saleId: string,
    row: CreateNestedLotForSaleInput,
    userStaffRoles?: StaffRoles | undefined,
  ): Promise<Result<Lot, LotError | AuthzError>>;

  attachExistingLot(
    userRole: string,
    saleId: string,
    lotId: string,
    userStaffRoles?: StaffRoles | undefined,
    attachVia?: LotAttachedToSalePayload["via"],
  ): Promise<Result<Lot, LotError | AuthzError>>;

  detachLot(
    userRole: string,
    saleId: string,
    lotId: string,
    userStaffRoles?: StaffRoles | undefined,
  ): Promise<Result<void, LotError | AuthzError>>;

  /** Puts unsold lots that have not opened back on the sale's premium; audited. */
  useSalePremiumForLots(input: {
    actorUserId: string;
    userRole: string;
    userStaffRoles?: StaffRoles | undefined;
    saleId: string;
    lotIds: readonly string[];
  }): Promise<Result<UseSalePremiumOutcome, LotError | AuthzError>>;
}

export interface ISaleService
  extends ISaleReadService,
    ISaleWriteService,
    ISaleLifecycleService,
    ISaleLotMembershipService {}
