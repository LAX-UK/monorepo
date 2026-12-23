import type { StaffRoles, UserRole } from "@auction/types";
import { LotError } from "../../lib/errors.js";
import { presentLotImages } from "../../lib/media-presenters.js";
import type { ILotLifecycleTransitionExecutor } from "../interfaces/catalog-routes/catalog-lot-lifecycle-transition-executor.js";
import {
  type CatalogRouteOutcome,
  catalogRouteFromResult,
} from "../interfaces/catalog-routes/catalog-route-http.js";
import type {
  ICatalogSaleLotMembershipHttpApplicationService,
  PresentedLot,
} from "../interfaces/catalog-routes/catalog-sale-lot-membership-http.js";
import type { ILotService } from "../interfaces/lot-service.js";
import type { IMediaAssetEnricher } from "../interfaces/media-asset-enricher.js";
import type { IMediaUrlResolver } from "../interfaces/media-url-resolver.js";
import type { ISaleService } from "../interfaces/sale-service.js";
import type { UseSalePremiumOutcome } from "../sale/sale-lot-premium.js";

export class CatalogSaleLotMembershipHttpApplicationService
  implements ICatalogSaleLotMembershipHttpApplicationService
{
  constructor(
    private readonly saleService: ISaleService,
    private readonly lotService: ILotService,
    private readonly lotLifecycleTransitionExecutor: ILotLifecycleTransitionExecutor,
    private readonly mediaUrlResolver: IMediaUrlResolver,
    private readonly mediaAssetEnricher: IMediaAssetEnricher,
  ) {}

  private async present(lot: PresentedLot): Promise<PresentedLot> {
    return presentLotImages(this.mediaUrlResolver, lot, this.mediaAssetEnricher);
  }

  async addLot(input: {
    role: UserRole;
    saleId: string;
    body: Parameters<ISaleService["addLot"]>[2];
    staffRoles: StaffRoles | undefined;
  }): Promise<CatalogRouteOutcome<PresentedLot>> {
    const result = await this.saleService.addLot(
      input.role,
      input.saleId,
      input.body,
      input.staffRoles,
    );
    if (result.isErr()) return catalogRouteFromResult(result);
    return { kind: "ok", data: await this.present(result.value), status: 201 };
  }

  async attachExistingLot(input: {
    role: UserRole;
    saleId: string;
    lotId: string;
    staffRoles: StaffRoles | undefined;
    via: "attach_endpoint" | "wizard";
  }): Promise<CatalogRouteOutcome<PresentedLot>> {
    const result = await this.saleService.attachExistingLot(
      input.role,
      input.saleId,
      input.lotId,
      input.staffRoles,
      input.via,
    );
    if (result.isErr()) return catalogRouteFromResult(result);
    return { kind: "ok", data: await this.present(result.value) };
  }

  async detachLot(input: {
    role: UserRole;
    saleId: string;
    lotId: string;
    staffRoles: StaffRoles | undefined;
  }): Promise<CatalogRouteOutcome<void>> {
    const result = await this.saleService.detachLot(
      input.role,
      input.saleId,
      input.lotId,
      input.staffRoles,
    );
    return catalogRouteFromResult(result);
  }

  async cancelLotOnSale(input: {
    userId: string;
    role: UserRole;
    saleId: string;
    lotId: string;
    staffRoles: StaffRoles | undefined;
    reason: string;
  }): Promise<CatalogRouteOutcome<PresentedLot>> {
    const lot = await this.lotService.getById(input.lotId);
    if (!lot || lot.saleId !== input.saleId) {
      return { kind: "err", error: new LotError("Lot not found in this sale", 404) };
    }
    const result = await this.lotLifecycleTransitionExecutor.cancelLot({
      userId: input.userId,
      role: input.role,
      lotId: input.lotId,
      staffRoles: input.staffRoles,
      note: input.reason.trim(),
    });
    if (result.isErr()) return catalogRouteFromResult(result);
    return { kind: "ok", data: await this.present(result.value) };
  }

  async useSalePremiumForLots(input: {
    userId: string;
    role: UserRole;
    saleId: string;
    lotIds: readonly string[];
    staffRoles: StaffRoles | undefined;
  }): Promise<CatalogRouteOutcome<UseSalePremiumOutcome>> {
    const result = await this.saleService.useSalePremiumForLots({
      actorUserId: input.userId,
      userRole: input.role,
      userStaffRoles: input.staffRoles,
      saleId: input.saleId,
      lotIds: input.lotIds,
    });
    if (result.isErr()) return catalogRouteFromResult(result);
    return { kind: "ok", data: result.value };
  }

  async setLotStatus(input: {
    userId: string;
    role: UserRole;
    saleId: string;
    lotId: string;
    staffRoles: StaffRoles | undefined;
    status: Parameters<ILotLifecycleTransitionExecutor["applyStaffLotStatus"]>[0]["status"];
    reason?: string;
  }): Promise<CatalogRouteOutcome<PresentedLot>> {
    if (input.status === "cancelled") {
      const reason = input.reason?.trim();
      if (!reason) {
        return { kind: "err", error: new LotError("Enter a reason for withdrawing", 400) };
      }
      return this.cancelLotOnSale({
        userId: input.userId,
        role: input.role,
        saleId: input.saleId,
        lotId: input.lotId,
        staffRoles: input.staffRoles,
        reason,
      });
    }
    const result = await this.lotLifecycleTransitionExecutor.applyStaffLotStatus({
      role: input.role,
      saleId: input.saleId,
      lotId: input.lotId,
      status: input.status,
      staffRoles: input.staffRoles,
      ...(input.reason !== undefined ? { reason: input.reason } : {}),
    });
    if (result.isErr()) return catalogRouteFromResult(result);
    return { kind: "ok", data: await this.present(result.value) };
  }
}
