"use server";

import { redirectWithAdminFlash } from "@/lib/admin/flash/flash.server";
import {
  assertAdminCapabilityForRedirect,
  denyUnlessAdminCapability,
} from "@/lib/auth/assert-admin-action-capability";
import {
  redirectIfStaffStepUpRequired,
  redirectToStaffReauth,
} from "@/lib/auth/step-up/staff-step-up.server";
import { stepUpErrorCode } from "@/lib/auth/step-up/step-up-error-code";
import { stepUpRequiredFailure } from "@/lib/auth/step-up/step-up-failure";
import { getAdminXeroOAuthConsentUrl } from "@/lib/data/http/admin-payments.server";
import { authedServerFetch } from "@/lib/data/http/authed-server-fetch";
import { getWriteContainer } from "@/lib/data/write-container.server";
import { type ActionResult, actionFailure, actionSuccess } from "@/lib/forms/form-result";
import { FINANCE_ACCESS, PAYMENT_WRITE_ACCESS } from "@/lib/navigation/staff-nav-access";
import { instrumentServerAction } from "@/lib/observability/instrument-server-action";
import { ADMIN_REFUND_BUYER_REASON_MIN, paymentRefundBodySchema } from "@auction/validators";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

export async function adminRefundPaymentAction(formData: FormData): Promise<void> {
  return instrumentServerAction(
    "adminRefundPaymentAction",
    async () => {
      const denied = await assertAdminCapabilityForRedirect(PAYMENT_WRITE_ACCESS);
      if (!denied.ok) {
        return redirectWithAdminFlash("/admin/payments", "error", denied.message);
      }
      const id = String(formData.get("paymentId") ?? "").trim();
      if (!id) return redirectWithAdminFlash("/admin/payments", "error", "Missing payment");
      const { adminPayments } = getWriteContainer();
      const r = await adminPayments.refund(id);
      if (!r.ok) {
        return redirectWithAdminFlash("/admin/payments", "error", r.message);
      }
      revalidatePath("/admin/payments");
      redirect("/admin/payments");
    },
    { formData },
  );
}

export async function adminCapturePaymentAction(formData: FormData): Promise<void> {
  return instrumentServerAction(
    "adminCapturePaymentAction",
    async () => {
      const denied = await assertAdminCapabilityForRedirect(PAYMENT_WRITE_ACCESS);
      if (!denied.ok) {
        return redirectWithAdminFlash("/admin/payments", "error", denied.message);
      }
      const id = String(formData.get("paymentId") ?? "").trim();
      if (!id) return redirectWithAdminFlash("/admin/payments", "error", "Missing payment");
      const { adminPayments } = getWriteContainer();
      const r = await adminPayments.capture(id);
      if (!r.ok) {
        if (stepUpErrorCode(r)) await redirectToStaffReauth("/admin/payments");
        return redirectWithAdminFlash("/admin/payments", "error", r.message);
      }
      revalidatePath("/admin/payments");
      redirect("/admin/payments");
    },
    { formData },
  );
}

export async function adminCapturePaymentResultAction(
  paymentId: string,
): Promise<ActionResult<void>> {
  return instrumentServerAction("adminCapturePaymentResultAction", async () => {
    const denied = await denyUnlessAdminCapability(PAYMENT_WRITE_ACCESS);
    if (denied) return denied;
    const id = paymentId.trim();
    if (!id) {
      return actionFailure("Missing payment");
    }
    const { adminPayments } = getWriteContainer();
    const r = await adminPayments.capture(id);
    if (!r.ok) {
      return actionFailure(r.message, undefined, r.status, r.code);
    }
    revalidatePath("/admin/payments");
    return actionSuccess();
  });
}

/** Refunds a captured payment. The reason is required here and kept on the audit event. */
export async function adminRefundPaymentResultAction(
  paymentId: string,
  input: { reason: string },
): Promise<ActionResult<void>> {
  return instrumentServerAction("adminRefundPaymentResultAction", async () => {
    const denied = await denyUnlessAdminCapability(PAYMENT_WRITE_ACCESS);
    if (denied) return denied;
    const id = paymentId.trim();
    if (!id) {
      return actionFailure("Missing payment");
    }
    const parsed = paymentRefundBodySchema.required().safeParse({ reason: input.reason });
    if (!parsed.success) {
      return actionFailure(
        `Enter a reason of at least ${ADMIN_REFUND_BUYER_REASON_MIN} characters.`,
        { reason: [`Enter a reason of at least ${ADMIN_REFUND_BUYER_REASON_MIN} characters.`] },
        400,
      );
    }
    const { adminPayments } = getWriteContainer();
    const r = await adminPayments.refund(id, parsed.data.reason);
    if (!r.ok) {
      return actionFailure(r.message, undefined, r.status, r.code);
    }
    revalidatePath("/admin/payments");
    return actionSuccess();
  });
}

export async function adminPaymentXeroSyncResultAction(
  paymentId: string,
): Promise<ActionResult<void>> {
  return instrumentServerAction("adminPaymentXeroSyncResultAction", async () => {
    const denied = await denyUnlessAdminCapability(FINANCE_ACCESS);
    if (denied) return denied;
    const id = paymentId.trim();
    if (!id) {
      return actionFailure("Missing payment");
    }
    const { adminPayments } = getWriteContainer();
    const r = await adminPayments.xeroSync(id);
    if (!r.ok) {
      // A stale staff sign-in: the panel asks the person to confirm it is them and sign in again.
      if (stepUpErrorCode(r)) return stepUpRequiredFailure();
      return actionFailure(r.message, undefined, r.status);
    }
    if (!r.data.ok) {
      return actionFailure(r.data.error ?? "Xero sync failed");
    }
    revalidatePath("/admin/payments");
    return actionSuccess();
  });
}

const XERO_PAGE = "/admin/integrations/xero";

export async function adminXeroOAuthStartAction(): Promise<void> {
  return instrumentServerAction("adminXeroOAuthStartAction", async () => {
    const denied = await assertAdminCapabilityForRedirect(FINANCE_ACCESS);
    if (!denied.ok) {
      return redirectWithAdminFlash("/admin/integrations/xero", "error", denied.message);
    }
    // Connecting hands the books to a new organisation: a stale sign-in is met here, before the
    // person is sent to Xero, not after they have approved access.
    const consent = await getAdminXeroOAuthConsentUrl();
    if (consent.kind === "step_up_required") return redirectToStaffReauth(XERO_PAGE);
    if (consent.kind === "unavailable") {
      return redirectWithAdminFlash(XERO_PAGE, "error", "Could not start Xero OAuth");
    }
    redirect(consent.url);
  });
}

export async function adminXeroDisconnectAction(): Promise<void> {
  return instrumentServerAction("adminXeroDisconnectAction", async () => {
    const denied = await assertAdminCapabilityForRedirect(FINANCE_ACCESS);
    if (!denied.ok) {
      return redirectWithAdminFlash("/admin/integrations/xero", "error", denied.message);
    }
    const res = await authedServerFetch("/admin/integrations/xero/disconnect", { method: "POST" });
    await redirectIfStaffStepUpRequired(res, XERO_PAGE);
    if (!res.ok) {
      return redirectWithAdminFlash("/admin/integrations/xero", "error", "Disconnect failed");
    }
    revalidatePath("/admin/integrations/xero");
    redirect("/admin/integrations/xero");
  });
}
