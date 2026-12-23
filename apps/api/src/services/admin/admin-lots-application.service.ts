import type { StaffRoles, UserRole } from "@auction/types";
import type { Lot } from "@auction/types";
import { AuthzError, LotError } from "../../lib/errors.js";
import type { BuyerDefaultService } from "../buyer-default/buyer-default.service.js";
import type { IAdminLotsApplicationService } from "../interfaces/admin-routes.js";
import type { ILotService } from "../interfaces/lot-service.js";
import type { LotLifecycleQueryService } from "../lot-lifecycle-query.service.js";
import type { LotTransitionOrchestrator } from "../lot-transition-orchestrator.js";
import type { AdminLotBrowseService } from "./admin-lot-browse.service.js";

export class AdminLotsApplicationService implements IAdminLotsApplicationService {
  constructor(
    private readonly lots: ILotService,
    private readonly lotBrowse: AdminLotBrowseService,
    private readonly lotTransitions: LotTransitionOrchestrator,
    private readonly lotLifecycleQuery: LotLifecycleQueryService,
    private readonly buyerDefaults: BuyerDefaultService,
  ) {}

  recordBuyerDefault(
    actor: Parameters<BuyerDefaultService["record"]>[0],
    lotId: string,
    input: Parameters<BuyerDefaultService["record"]>[2],
  ) {
    return this.buyerDefaults.record(actor, lotId, input);
  }

  buyerDefaultFacts(actor: Parameters<BuyerDefaultService["factsForLot"]>[0], lotId: string) {
    return this.buyerDefaults.factsForLot(actor, lotId);
  }

  async approveWithdrawalRequest(
    adminUserId: string,
    adminRole: UserRole,
    lotId: string,
    adminStaffRoles?: StaffRoles | undefined,
  ): Promise<
    | { ok: true; data: Lot }
    | { ok: false; status: number; error: string; code?: string | undefined }
  > {
    const result = await this.lots.approveWithdrawalRequest(
      adminUserId,
      adminRole,
      lotId,
      adminStaffRoles,
    );
    if (result.isOk()) {
      return { ok: true, data: result.value };
    }
    const e = result.error;
    if (e instanceof LotError && e.code) {
      return { ok: false, status: e.status, error: e.message, code: e.code };
    }
    if (e instanceof AuthzError) {
      return { ok: false, status: e.status, error: e.message };
    }
    return { ok: false, status: (e as { status?: number }).status ?? 400, error: e.message };
  }

  async declineWithdrawalRequest(
    adminUserId: string,
    adminRole: UserRole,
    lotId: string,
    reason: string,
    adminStaffRoles?: StaffRoles | undefined,
  ): Promise<
    | { ok: true; data: { taskId: string } }
    | { ok: false; status: number; error: string; code?: string | undefined }
  > {
    const result = await this.lots.declineWithdrawalRequest(
      adminUserId,
      adminRole,
      lotId,
      reason,
      adminStaffRoles,
    );
    if (result.isOk()) {
      return { ok: true, data: result.value };
    }
    const e = result.error;
    if (e instanceof LotError && e.code) {
      return { ok: false, status: e.status, error: e.message, code: e.code };
    }
    return { ok: false, status: (e as { status?: number }).status ?? 400, error: e.message };
  }

  listAttachable(...args: Parameters<AdminLotBrowseService["listAttachable"]>) {
    return this.lotBrowse.listAttachable(...args);
  }

  returnToInventory(...args: Parameters<LotTransitionOrchestrator["returnToInventory"]>) {
    return this.lotTransitions.returnToInventory(...args);
  }

  async getLifecycle(lotId: string, opts: { limit?: number; includeSaleContext?: boolean } = {}) {
    const snapshot = await this.lotLifecycleQuery.getSnapshot(lotId);
    const events = await this.lotLifecycleQuery.timeline(lotId, {
      limit: opts.limit ?? 10,
      includeSaleContext: opts.includeSaleContext ?? true,
    });
    return { snapshot, events };
  }
}
