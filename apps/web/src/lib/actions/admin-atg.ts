"use server";

import { ATG_ACTION_CAPABILITY } from "@/lib/admin/sales/sale-atg-actions";
import { humanizeAtgAdminError } from "@/lib/atg/admin-atg-errors";
import { denyUnlessAdminCapability } from "@/lib/auth/assert-admin-action-capability";
import { authedServerFetch } from "@/lib/data/http/authed-server-fetch";
import { type ActionResult, actionFailure, actionSuccess } from "@/lib/forms/form-result";
import { SALES_ACCESS } from "@/lib/navigation/staff-nav-access";
import { instrumentServerAction } from "@/lib/observability/instrument-server-action";
import {
  ATG_AUCTION_TYPES,
  ATG_DISTRIBUTIONS,
  type AtgSaleAction,
  type AtgSaleSettings,
  type AtgSyncJobState,
} from "@auction/types";
import { THE_SALEROOM_LINK_ERROR, theSaleroomLinkInputSchema } from "@auction/validators";
import { z } from "zod";

const saleActionSchema = z.object({
  saleId: z.string().uuid(),
  action: z.enum(["push", "publish", "close", "poll"]),
});

/**
 * Queue an ATG push, publish or close for a sale, or a fresh check of ATG (`poll`); the worker
 * performs the sync. The same capability the ATG routes check, not the sales access.
 */
export async function adminAtgSaleActionResultAction(
  saleId: string,
  action: AtgSaleAction,
): Promise<ActionResult<{ jobId: string }>> {
  return instrumentServerAction("adminAtgSaleActionResultAction", async () => {
    const denied = await denyUnlessAdminCapability(ATG_ACTION_CAPABILITY);
    if (denied) return denied;

    const parsed = saleActionSchema.safeParse({ saleId, action });
    if (!parsed.success) return actionFailure("Invalid ATG action");

    const res = await authedServerFetch(
      `/admin/integrations/atg/sales/${parsed.data.saleId}/${parsed.data.action}`,
      { method: "POST", skipActingLegalEntityHeader: true },
    );
    const body = (await res.json().catch(() => ({}))) as {
      data?: { jobId: string };
      error?: unknown;
      code?: string;
    };
    if (!res.ok) {
      const code = typeof body.code === "string" ? body.code : undefined;
      const raw =
        typeof body.error === "string"
          ? body.error
          : body.error != null && typeof body.error === "object" && "message" in body.error
            ? String((body.error as { message: unknown }).message)
            : "atg_action_failed";
      return actionFailure(humanizeAtgAdminError(code, raw), undefined, res.status, code);
    }
    if (!body.data) return actionFailure("invalid_response");
    return actionSuccess(body.data);
  });
}

const saleSettingsSchema = z.object({
  saleId: z.string().uuid(),
  auctionType: z.enum(ATG_AUCTION_TYPES),
  distribution: z.enum(ATG_DISTRIBUTIONS),
  confirmPublic: z.boolean(),
});

/** Save the sale's ATG auction type and distribution; a linked sale is re-pushed. */
export async function adminAtgSaleSettingsAction(
  saleId: string,
  settings: AtgSaleSettings,
  confirmPublic: boolean,
): Promise<ActionResult<{ settings: AtgSaleSettings; pushJobId: string | null }>> {
  return instrumentServerAction("adminAtgSaleSettingsAction", async () => {
    const denied = await denyUnlessAdminCapability(SALES_ACCESS);
    if (denied) return denied;

    const parsed = saleSettingsSchema.safeParse({ saleId, ...settings, confirmPublic });
    if (!parsed.success) return actionFailure("Invalid ATG settings");
    const { saleId: id, ...body } = parsed.data;

    const res = await authedServerFetch(`/admin/integrations/atg/sales/${id}/settings`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      skipActingLegalEntityHeader: true,
    });
    const json = (await res.json().catch(() => ({}))) as {
      data?: { settings: AtgSaleSettings; pushJobId: string | null };
      error?: unknown;
      code?: string;
    };
    if (!res.ok) {
      const code = typeof json.code === "string" ? json.code : undefined;
      const raw = typeof json.error === "string" ? json.error : "atg_action_failed";
      return actionFailure(humanizeAtgAdminError(code, raw), undefined, res.status, code);
    }
    if (!json.data) return actionFailure("invalid_response");
    return actionSuccess(json.data);
  });
}

const saleLinkSchema = z.object({
  saleId: z.string().uuid(),
  whiteLabelUrl: z.string().max(2048).nullable(),
});

/** Save, or clear with null, the sale's page on LAX Auctions. The API checks the host. */
export async function adminAtgSaleLinkAction(
  saleId: string,
  whiteLabelUrl: string | null,
): Promise<ActionResult<{ whiteLabelUrl: string | null }>> {
  return instrumentServerAction("adminAtgSaleLinkAction", async () => {
    const denied = await denyUnlessAdminCapability(SALES_ACCESS);
    if (denied) return denied;

    const parsed = saleLinkSchema.safeParse({ saleId, whiteLabelUrl });
    if (!parsed.success) return actionFailure("Invalid sale link");

    const res = await authedServerFetch(
      `/admin/integrations/atg/sales/${parsed.data.saleId}/link`,
      {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ whiteLabelUrl: parsed.data.whiteLabelUrl }),
        skipActingLegalEntityHeader: true,
      },
    );
    const json = (await res.json().catch(() => ({}))) as {
      data?: { whiteLabelUrl: string | null };
      error?: unknown;
      code?: string;
    };
    if (!res.ok) {
      const code = typeof json.code === "string" ? json.code : undefined;
      const raw = typeof json.error === "string" ? json.error : "atg_action_failed";
      // The link's refusals (422 not a page on the site, 409 not a LAX Auctions sale) carry their
      // own wording; the push copy for the same codes would describe another action.
      const ownMessage = res.status === 422 || res.status === 409;
      const message = ownMessage ? raw : humanizeAtgAdminError(code, raw);
      return actionFailure(message, undefined, res.status, code);
    }
    if (!json.data) return actionFailure("invalid_response");
    return actionSuccess(json.data);
  });
}

const saleroomLinkSchema = z.object({
  saleId: z.string().uuid(),
  url: theSaleroomLinkInputSchema,
});

/** Save the sale's the-saleroom page, or clear it with a blank. Works in any ATG state. */
export async function adminAtgSaleroomLinkAction(
  saleId: string,
  url: string,
): Promise<ActionResult<{ saleroomUrl: string | null }>> {
  return instrumentServerAction("adminAtgSaleroomLinkAction", async () => {
    const denied = await denyUnlessAdminCapability(SALES_ACCESS);
    if (denied) return denied;

    const parsed = saleroomLinkSchema.safeParse({ saleId, url });
    if (!parsed.success) {
      return actionFailure(parsed.error.issues[0]?.message ?? THE_SALEROOM_LINK_ERROR);
    }
    const res = await authedServerFetch(
      `/admin/integrations/atg/sales/${parsed.data.saleId}/saleroom-link`,
      {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: parsed.data.url }),
        skipActingLegalEntityHeader: true,
      },
    );
    const json = (await res.json().catch(() => ({}))) as {
      data?: { saleroomUrl: string | null };
      error?: unknown;
      code?: string;
    };
    if (!res.ok) {
      const code = typeof json.code === "string" ? json.code : undefined;
      const raw = typeof json.error === "string" ? json.error : "atg_action_failed";
      return actionFailure(humanizeAtgAdminError(code, raw), undefined, res.status, code);
    }
    if (!json.data) return actionFailure("invalid_response");
    return actionSuccess(json.data);
  });
}

const jobIdSchema = z.string().min(1);

/** Poll BullMQ job state for the ATG tab after push / publish / close. */
export async function adminAtgJobStateAction(
  jobId: string,
): Promise<ActionResult<{ state: AtgSyncJobState }>> {
  return instrumentServerAction("adminAtgJobStateAction", async () => {
    const denied = await denyUnlessAdminCapability(SALES_ACCESS);
    if (denied) return denied;

    const parsed = jobIdSchema.safeParse(jobId);
    if (!parsed.success) return actionFailure("Invalid job id");

    const res = await authedServerFetch(
      `/admin/integrations/atg/jobs/${encodeURIComponent(parsed.data)}`,
      { skipActingLegalEntityHeader: true },
    );
    const body = (await res.json().catch(() => ({}))) as {
      data?: { state: AtgSyncJobState };
      error?: unknown;
      code?: string;
    };
    if (!res.ok) {
      const code = typeof body.code === "string" ? body.code : undefined;
      return actionFailure(
        humanizeAtgAdminError(code, "Could not load ATG job status"),
        undefined,
        res.status,
        code,
      );
    }
    if (!body.data?.state) return actionFailure("invalid_response");
    return actionSuccess(body.data);
  });
}
