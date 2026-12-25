"use server";

import {
  BOOKS_DISCONNECTED,
  type BooksCallbackErrorCode,
  booksCallbackErrorParam,
} from "@/lib/admin/finance/books-callback-error";
import { BOOKS_INTEGRATION_PATH } from "@/lib/admin/finance/books-connection.vm";
import { assertAdminCapabilityForRedirect } from "@/lib/auth/assert-admin-action-capability";
import {
  isStaffStepUpResponse,
  redirectToStaffReauth,
} from "@/lib/auth/step-up/staff-step-up.server";
import {
  getBooksConsentUrl,
  getBooksManagementStatus,
} from "@/lib/data/http/admin-books-connection.server";
import { authedServerFetch } from "@/lib/data/http/authed-server-fetch";
import { BOOKS_CONNECTION_MANAGE_ACCESS } from "@/lib/navigation/staff-nav-access";
import { instrumentServerAction } from "@/lib/observability/instrument-server-action";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

/** A Books organisation id: digits, never starting with 0. */
const ORGANISATION_ID = /^[1-9][0-9]{5,20}$/;

function leaveWith(param: string): never {
  redirect(`${BOOKS_INTEGRATION_PATH}?books=${encodeURIComponent(param)}`);
}

function leaveWithError(code: BooksCallbackErrorCode): never {
  return leaveWith(booksCallbackErrorParam(code));
}

/**
 * Sends the person to Zoho to approve access for the organisation they typed. A stale sign-in is
 * met here, before they are sent to Zoho, not after they have approved.
 */
export async function connectBooksAction(formData: FormData): Promise<void> {
  return instrumentServerAction("connectBooksAction", async () => {
    const denied = await assertAdminCapabilityForRedirect(BOOKS_CONNECTION_MANAGE_ACCESS);
    if (!denied.ok) return leaveWithError("not_authorised");
    const organizationId = String(formData.get("organizationId") ?? "").trim();
    const entity = String(formData.get("entity") ?? "");
    if (!ORGANISATION_ID.test(organizationId)) return leaveWithError("rejected");
    let status: Awaited<ReturnType<typeof getBooksManagementStatus>>;
    try {
      status = await getBooksManagementStatus();
    } catch {
      return leaveWithError("unavailable");
    }
    // The companies are the ones the server names; anything else is not one.
    if (!status.entities.some((e) => e.legalEntity === entity)) return leaveWithError("rejected");
    // One organisation per company: changing it means disconnecting the current one first.
    const hasOtherOrganisation = status.connections.some(
      (c) => c.legalEntity === entity && !c.orphan && c.organizationId !== organizationId,
    );
    if (hasOtherOrganisation) return leaveWithError("disconnect_first");
    const consent = await getBooksConsentUrl({ organizationId, entity });
    if (consent.kind === "step_up_required") return redirectToStaffReauth(BOOKS_INTEGRATION_PATH);
    if (consent.kind === "rejected") {
      return leaveWithError(consent.protectedOrganisation ? "protected_organization" : "rejected");
    }
    if (consent.kind === "unavailable") return leaveWithError("unavailable");
    redirect(consent.url);
  });
}

/**
 * Removes the stored sign-in of one organisation, including one that belongs to no company.
 * Access can also be revoked in Zoho.
 */
export async function disconnectBooksAction(formData: FormData): Promise<void> {
  return instrumentServerAction("disconnectBooksAction", async () => {
    const denied = await assertAdminCapabilityForRedirect(BOOKS_CONNECTION_MANAGE_ACCESS);
    if (!denied.ok) return leaveWithError("not_authorised");
    const organizationId = String(formData.get("organizationId") ?? "").trim();
    if (!ORGANISATION_ID.test(organizationId)) return leaveWithError("rejected");
    const res = await authedServerFetch("/admin/finance/integrations/books/disconnect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ organizationId }),
    });
    if (await isStaffStepUpResponse(res)) return redirectToStaffReauth(BOOKS_INTEGRATION_PATH);
    if (!res.ok) return leaveWithError("unavailable");
    revalidatePath(BOOKS_INTEGRATION_PATH);
    return leaveWith(BOOKS_DISCONNECTED);
  });
}
