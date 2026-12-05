"use server";

import { readApiActionErrorMeta } from "@/lib/actions/_utils";
import { revalidateAdminSaleDetail } from "@/lib/actions/revalidate-admin-sale-detail";
import { denyUnlessAdminCapability } from "@/lib/auth/assert-admin-action-capability";
import { stepUpErrorCode } from "@/lib/auth/step-up/step-up-error-code";
import { getWriteContainer } from "@/lib/data/write-container.server";
import {
  type ActionResult,
  actionFailure,
  actionSuccess,
  firstZodErrorMessage,
  zodErrorToFieldErrors,
} from "@/lib/forms/form-result";
import { LOTS_ACCESS, SALES_ACCESS } from "@/lib/navigation/staff-nav-access";
import { instrumentServerAction } from "@/lib/observability/instrument-server-action";
import type { LotStatus } from "@auction/types";
import { cancelLotBodySchema } from "@auction/validators";
import { revalidatePath } from "next/cache";

/** How many people a sale alert would reach; null when it cannot be read (the box then has no count). */
export async function adminSaleAnnouncePreviewAction(
  saleId: string,
): Promise<ActionResult<{ subscribers: number }>> {
  return instrumentServerAction("adminSaleAnnouncePreviewAction", async () => {
    const denied = await denyUnlessAdminCapability(SALES_ACCESS);
    if (denied && !denied.ok) return denied;
    const id = saleId.trim();
    if (!id) return actionFailure("Missing sale");
    const { adminSales } = getWriteContainer();
    const r = await adminSales.announcePreview(id);
    if (!r.ok) return actionFailure(r.message, undefined, r.status);
    return actionSuccess({ subscribers: r.data.data.subscribers });
  });
}

export async function adminPublishSaleResultAction(
  saleId: string,
  options?: { announce?: boolean },
): Promise<ActionResult<void>> {
  return instrumentServerAction("adminPublishSaleResultAction", async () => {
    const denied = await denyUnlessAdminCapability(SALES_ACCESS);
    if (denied && !denied.ok) return denied;
    const id = saleId.trim();
    if (!id) return actionFailure("Missing sale");
    const { adminSales } = getWriteContainer();
    const r = await adminSales.publish(id, options);
    if (!r.ok) {
      const meta = readApiActionErrorMeta(r.body);
      return actionFailure(r.message, undefined, r.status, r.code, meta);
    }
    revalidateAdminSaleDetail(id);
    revalidatePath("/");
    return actionSuccess();
  });
}

export async function adminUnpublishSaleResultAction(saleId: string): Promise<ActionResult<void>> {
  return instrumentServerAction("adminUnpublishSaleResultAction", async () => {
    const denied = await denyUnlessAdminCapability(SALES_ACCESS);
    if (denied && !denied.ok) return denied;
    const id = saleId.trim();
    if (!id) return actionFailure("Missing sale");
    const { adminSales } = getWriteContainer();
    const r = await adminSales.unpublish(id);
    if (!r.ok) {
      const meta = readApiActionErrorMeta(r.body);
      return actionFailure(r.message, undefined, r.status, r.code, meta);
    }
    revalidateAdminSaleDetail(id);
    revalidatePath("/admin/lots");
    revalidatePath("/");
    return actionSuccess();
  });
}

/** Cancels a sale; the reason, when given, is kept with the sale and in the audit log. */
export async function adminCancelSaleResultAction(
  saleId: string,
  reason?: string,
): Promise<ActionResult<void>> {
  return instrumentServerAction("adminCancelSaleResultAction", async () => {
    const denied = await denyUnlessAdminCapability(SALES_ACCESS);
    if (denied && !denied.ok) return denied;
    const id = saleId.trim();
    if (!id) return actionFailure("Missing sale");
    const { adminSales } = getWriteContainer();
    const trimmed = reason?.trim();
    const r = await adminSales.cancel(id, trimmed ? { reason: trimmed.slice(0, 500) } : {});
    if (!r.ok) return actionFailure(r.message, undefined, r.status, stepUpErrorCode(r));
    revalidateAdminSaleDetail(id);
    revalidatePath("/");
    return actionSuccess();
  });
}

export async function adminMarkSaleEndedResultAction(
  saleId: string,
  reason?: string,
): Promise<ActionResult<void>> {
  return instrumentServerAction("adminMarkSaleEndedResultAction", async () => {
    const denied = await denyUnlessAdminCapability(SALES_ACCESS);
    if (denied && !denied.ok) return denied;
    const id = saleId.trim();
    if (!id) return actionFailure("Missing sale");
    const { adminSales } = getWriteContainer();
    const r = await adminSales.markEnded(id, reason ? { reason } : {});
    if (!r.ok) return actionFailure(r.message, undefined, r.status);
    revalidateAdminSaleDetail(id);
    revalidatePath(`/sales/${id}`);
    revalidatePath("/", "layout");
    revalidatePath("/");
    return actionSuccess();
  });
}

export async function adminCancelLotInSaleResultAction(
  saleId: string,
  lotId: string,
  reason: string,
): Promise<ActionResult<void>> {
  return instrumentServerAction("adminCancelLotInSaleResultAction", async () => {
    const denied = await denyUnlessAdminCapability(SALES_ACCESS);
    if (denied && !denied.ok) return denied;
    const sid = saleId.trim();
    const lid = lotId.trim();
    if (!sid || !lid) return actionFailure("Missing sale or lot");
    const parsed = cancelLotBodySchema.safeParse({ reason });
    if (!parsed.success) {
      return actionFailure(firstZodErrorMessage(parsed.error), zodErrorToFieldErrors(parsed.error));
    }
    const { adminSales } = getWriteContainer();
    const r = await adminSales.cancelLot(sid, lid, parsed.data);
    if (!r.ok) return actionFailure(r.message, undefined, r.status, stepUpErrorCode(r));
    revalidateAdminSaleDetail(sid);
    revalidatePath("/admin/lots");
    revalidatePath("/lot", "layout");
    revalidatePath("/", "layout");
    return actionSuccess();
  });
}

export async function adminSetLotStatusResultAction(
  saleId: string,
  lotId: string,
  status: LotStatus,
  reason?: string,
): Promise<ActionResult<void>> {
  return instrumentServerAction("adminSetLotStatusResultAction", async () => {
    const denied = await denyUnlessAdminCapability(SALES_ACCESS);
    if (denied && !denied.ok) return denied;
    const sid = saleId.trim();
    const lid = lotId.trim();
    if (!sid || !lid) return actionFailure("Missing sale or lot");
    const { adminSales } = getWriteContainer();
    const r = await adminSales.setLotStatus(sid, lid, status, reason);
    if (!r.ok) return actionFailure(r.message, undefined, r.status, stepUpErrorCode(r));
    revalidateAdminSaleDetail(sid);
    revalidatePath("/admin/lots");
    revalidatePath("/lot", "layout");
    revalidatePath("/", "layout");
    return actionSuccess();
  });
}

export async function adminAttachLotToSaleResultAction(
  saleId: string,
  lotId: string,
  opts?: { via?: "attach_endpoint" | "wizard" },
): Promise<ActionResult<void>> {
  return instrumentServerAction("adminAttachLotToSaleResultAction", async () => {
    const denied = await denyUnlessAdminCapability(LOTS_ACCESS);
    if (denied && !denied.ok) return denied;
    const sid = saleId.trim();
    const lid = lotId.trim();
    if (!sid || !lid) return actionFailure("Missing sale or lot");
    const { adminSales } = getWriteContainer();
    const r = await adminSales.attachLot(sid, lid, opts?.via);
    if (!r.ok) return actionFailure(r.message, undefined, r.status);
    revalidateAdminSaleDetail(sid);
    revalidatePath("/admin/lots");
    return actionSuccess();
  });
}

/**
 * Puts the chosen lots back on their sale's buyer's premium. The API changes only unsold lots
 * whose bidding has not opened, records who did it, and says how many changed.
 */
export async function adminUseSalePremiumForLotsResultAction(
  saleId: string,
  lotIds: readonly string[],
): Promise<ActionResult<{ updated: number; skipped: number }>> {
  return instrumentServerAction("adminUseSalePremiumForLotsResultAction", async () => {
    const denied = await denyUnlessAdminCapability(LOTS_ACCESS);
    if (denied && !denied.ok) return denied;
    const sid = saleId.trim();
    const ids = lotIds.map((id) => id.trim()).filter(Boolean);
    if (!sid || ids.length === 0) return actionFailure("Missing sale or lots");
    const { adminSales } = getWriteContainer();
    const r = await adminSales.useSalePremiumForLots(sid, ids);
    if (!r.ok) return actionFailure(r.message, undefined, r.status);
    revalidateAdminSaleDetail(sid);
    revalidatePath("/admin/lots");
    revalidatePath("/lot", "layout");
    return actionSuccess({
      updated: r.data.data.updatedLotIds.length,
      skipped: r.data.data.skipped.length,
    });
  });
}

export async function adminDetachLotFromSaleResultAction(
  saleId: string,
  lotId: string,
): Promise<ActionResult<void>> {
  return instrumentServerAction("adminDetachLotFromSaleResultAction", async () => {
    const denied = await denyUnlessAdminCapability(LOTS_ACCESS);
    if (denied && !denied.ok) return denied;
    const sid = saleId.trim();
    const lid = lotId.trim();
    if (!sid || !lid) return actionFailure("Missing sale or lot");
    const { adminSales } = getWriteContainer();
    const r = await adminSales.detachLot(sid, lid);
    if (!r.ok) return actionFailure(r.message, undefined, r.status);
    revalidateAdminSaleDetail(sid);
    revalidatePath("/admin/lots");
    return actionSuccess();
  });
}
