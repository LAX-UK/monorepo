"use server";

import { denyUnlessAdminCapability } from "@/lib/auth/assert-admin-action-capability";
import { stepUpErrorCode } from "@/lib/auth/step-up/step-up-error-code";
import { stepUpRequiredFailure } from "@/lib/auth/step-up/step-up-failure";
import { getWriteContainer } from "@/lib/data/write-container.server";
import { type ActionResult, actionFailure, actionSuccess } from "@/lib/forms/form-result";
import { organisationHref } from "@/lib/navigation/client-routes";
import { PAYOUT_PROCESS_ACCESS } from "@/lib/navigation/staff-nav-access";
import { instrumentServerAction } from "@/lib/observability/instrument-server-action";
import { getSiteUrl } from "@/lib/site-url";
import { normalizeApiErrorMessage } from "@auction/validators";
import { revalidatePath } from "next/cache";

export async function adminSyncStripeConnectAction(
  legalEntityId: string,
): Promise<ActionResult<void>> {
  return instrumentServerAction("adminSyncStripeConnectAction", async () => {
    const denied = await denyUnlessAdminCapability(PAYOUT_PROCESS_ACCESS);
    if (denied && !denied.ok) {
      return denied;
    }
    const res = await getWriteContainer().adminStripeConnect.sync(legalEntityId);
    if (!res.ok) {
      if (stepUpErrorCode(res)) return stepUpRequiredFailure();
      const err =
        res.body && typeof res.body === "object" && "error" in res.body
          ? (res.body as { error?: unknown }).error
          : undefined;
      return actionFailure(normalizeApiErrorMessage(err, "sync_failed"), undefined, res.status);
    }
    revalidatePath(`/admin/legal-entities/${legalEntityId}`);
    return actionSuccess();
  });
}

export async function adminCreateStripeConnectOnboardingLinkAction(
  legalEntityId: string,
  kind: "individual" | "organisation",
): Promise<ActionResult<{ url: string }>> {
  return instrumentServerAction("adminCreateStripeConnectOnboardingLinkAction", async () => {
    const denied = await denyUnlessAdminCapability(PAYOUT_PROCESS_ACCESS);
    if (denied && !denied.ok) {
      return denied;
    }
    const site = getSiteUrl();
    const returnPath =
      kind === "organisation"
        ? organisationHref("payouts", legalEntityId)
        : "/selling/payout-setup";
    const returnUrl = `${site}${returnPath}`;
    const res = await getWriteContainer().adminStripeConnect.createOnboardingLink(
      legalEntityId,
      returnUrl,
      returnUrl,
    );
    if (!res.ok) {
      if (stepUpErrorCode(res)) return stepUpRequiredFailure();
      const err =
        res.body && typeof res.body === "object" && "error" in res.body
          ? (res.body as { error?: unknown }).error
          : undefined;
      return actionFailure(
        normalizeApiErrorMessage(err, "onboarding_link_failed"),
        undefined,
        res.status,
      );
    }
    return actionSuccess({ url: res.data.url });
  });
}
