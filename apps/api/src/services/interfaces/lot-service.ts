import type { PublicBidHistory } from "@auction/domain";
import type { ArchiveEndedAggregateFilter, ListLotsFilter } from "@auction/persistence/interfaces";
import type { CreateLotInput, Lot, Sale, StaffRoles, UserRole } from "@auction/types";
import type { UpdateLotMarketingDetailsInput } from "@auction/validators";
import type { Result } from "neverthrow";
import type { LotCancelledPayload } from "../../domain/lot-events.js";
import type { AuthzError, LotError } from "../../lib/errors.js";
import type { LotForViewer, LotViewer, ReadableAnyLot } from "../../lib/public-lot-parties.js";
import type { ReturnToInventoryInput } from "../lot-transition-orchestrator.js";
import type { ServerPartyFilter } from "../lot/lot-public-api.js";
import type { ListBidsForPublicApiResult } from "../lot/lot-types.js";

export interface ILotReadService {
  getById(id: string): Promise<Lot | null>;

  list(filter: ListLotsFilter): Promise<Lot[]>;

  listLotsForPublicApi(
    filter: ListLotsFilter,
    viewerRole: string | undefined,
    viewerStaffRoles?: StaffRoles | undefined,
    memberAccountIds?: ReadonlySet<string>,
    serverPartyFilter?: ServerPartyFilter,
  ): Promise<{ data: ReadableAnyLot[] }>;

  /**
   * Lots as a non-staff reader gets them: one whose result is still open shows as ended, with no
   * result, and no buyer or seller id is left unless `viewer` is that party.
   */
  presentForPublic<T extends Lot>(
    lots: readonly T[],
    viewer?: LotViewer,
  ): Promise<LotForViewer<T>[]>;

  /** Tags the lots of a sale run on ATG with their ATG state and result; other lots pass through. */
  withAtgState<T extends Lot>(
    lots: readonly T[],
    sale: Pick<Sale, "id" | "atgAuctionState"> | null,
  ): Promise<T[]>;

  listBidsForPublicApi(input: {
    lotId: string;
    viewerRole: UserRole;
    viewerStaffRoles?: StaffRoles | undefined;
    viewerId: string | undefined;
    limitQuery: string | undefined;
  }): Promise<ListBidsForPublicApiResult>;

  /** The anonymised public history of a lot (no bidder, paddle or account). */
  listPublicBidHistory(input: {
    lotId: string;
    viewerId: string | undefined;
    limitQuery: string | undefined;
  }): Promise<{ kind: "ok"; data: PublicBidHistory } | { kind: "not_found" }>;

  countWatchersForPublicApi(
    lotId: string,
  ): Promise<{ kind: "ok"; count: number } | { kind: "not_found" }>;

  countMatching(filter: Omit<ListLotsFilter, "limit" | "offset" | "sort">): Promise<number>;

  archiveEndedSummary(
    filter: ArchiveEndedAggregateFilter,
  ): Promise<{ total: string; count: number }>;
}

export interface ILotWriteService {
  create(sellerId: string, input: CreateLotInput): Promise<Result<Lot, LotError>>;

  update(
    userRole: string,
    lotId: string,
    input: Partial<CreateLotInput>,
    userStaffRoles?: StaffRoles | undefined,
    /** The `updatedAt` a staff form loaded; the edit is refused with a 409 if the lot has moved on. */
    options?: { expectedUpdatedAt?: Date | undefined; actorUserId?: string | undefined },
  ): Promise<Result<Lot, LotError | AuthzError>>;

  updateMarketingDetails(
    userRole: string,
    lotId: string,
    patch: UpdateLotMarketingDetailsInput,
    userStaffRoles?: StaffRoles | undefined,
    /** The staff member making the edit, recorded with what changed. */
    actorUserId?: string | undefined,
    /** The `updatedAt` a staff form loaded; the edit is refused with a 409 if the lot has moved on. */
    expectedUpdatedAt?: Date | undefined,
  ): Promise<Result<Lot, LotError | AuthzError>>;
}

export interface ILotLifecycleService {
  publish(
    userId: string,
    userRole: string,
    lotId: string,
    userStaffRoles?: StaffRoles | undefined,
  ): Promise<Result<Lot, LotError | AuthzError>>;

  cancel(
    userId: string,
    userRole: string,
    lotId: string,
    userStaffRoles?: StaffRoles | undefined,
    cancelReason?: LotCancelledPayload["reason"],
    note?: string,
  ): Promise<Result<Lot, LotError | AuthzError>>;

  bulkPublishOrCancel(
    userId: string,
    userRole: string,
    ids: string[],
    op: "publish" | "cancel",
    userStaffRoles?: StaffRoles | undefined,
    reason?: string,
  ): Promise<
    Result<
      {
        attempted: number;
        failed: number;
        errors: Array<{ lotId: string; message: string; code?: string }>;
      },
      AuthzError
    >
  >;

  returnToInventory(
    actorUserId: string,
    userRole: string,
    lotId: string,
    input: ReturnToInventoryInput,
    userStaffRoles?: StaffRoles | undefined,
  ): Promise<Result<Lot, LotError | AuthzError>>;

  requestWithdrawal(
    sellerUserId: string,
    lotId: string,
  ): Promise<Result<{ taskId: string; alreadyPending: boolean }, LotError | AuthzError>>;

  approveWithdrawalRequest(
    adminUserId: string,
    adminRole: UserRole,
    lotId: string,
    adminStaffRoles?: StaffRoles | undefined,
  ): Promise<Result<Lot, LotError | AuthzError>>;

  declineWithdrawalRequest(
    adminUserId: string,
    adminRole: UserRole,
    lotId: string,
    reason: string,
    adminStaffRoles?: StaffRoles | undefined,
  ): Promise<Result<{ taskId: string }, LotError | AuthzError>>;
}

export interface ILotService extends ILotReadService, ILotWriteService, ILotLifecycleService {}
