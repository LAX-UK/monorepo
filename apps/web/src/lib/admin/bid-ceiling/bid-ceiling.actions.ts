"use server";

import { denyUnlessAdminCapability } from "@/lib/auth/assert-admin-action-capability";
import { isStaffStepUpResponse } from "@/lib/auth/step-up/staff-step-up.server";
import { stepUpRequiredFailure } from "@/lib/auth/step-up/step-up-failure";
import { authedServerFetch } from "@/lib/data/http/authed-fetch.server";
import { type ActionResult, actionFailure, actionSuccess } from "@/lib/forms/form-result";
import { PLATFORM_ADMIN_ACCESS, SALES_ACCESS } from "@/lib/navigation/staff-nav-access";
import { instrumentServerAction } from "@/lib/observability/instrument-server-action";
import { bidCeilingViewSchema } from "@auction/validators";
import { revalidatePath } from "next/cache";
import { z } from "zod";

export type BidCeilingTarget =
  | { kind: "lot"; id: string }
  | { kind: "sale"; id: string }
  | { kind: "platform" };

export type BidCeilingChangeInput = {
  /** Pounds, or `null` to clear a lot's or sale's override. */
  ceiling: string | null;
  reason: string;
};

const REASON_MIN = 3;
const idSchema = z.string().uuid();

function pathFor(target: BidCeilingTarget): string | null {
  if (target.kind === "platform") return "/admin/settings/bidding/ceiling";
  const id = idSchema.safeParse(target.id);
  if (!id.success) return null;
  return `/admin/${target.kind === "lot" ? "lots" : "sales"}/${id.data}/bid-ceiling`;
}

async function readRefusal(res: Response): Promise<{
  message: string;
  code?: string;
  details?: Record<string, unknown>;
}> {
  const body = (await res.json().catch(() => null)) as {
    error?: unknown;
    code?: unknown;
    details?: unknown;
  } | null;
  const message =
    typeof body?.error === "string" && body.error.length > 0
      ? body.error.slice(0, 280)
      : "We couldn't save the ceiling. Try again.";
  return {
    message,
    ...(typeof body?.code === "string" ? { code: body.code } : {}),
    ...(body?.details && typeof body.details === "object"
      ? { details: body.details as Record<string, unknown> }
      : {}),
  };
}

/**
 * Changes a bid ceiling: a lot's or a sale's (sales managers, administrators) or the platform
 * default (administrators). The API checks the same permission, the recent sign-in, the reason and
 * the rules; a refusal comes back with its code and the amounts it names.
 */
export async function changeBidCeilingAction(
  target: BidCeilingTarget,
  input: BidCeilingChangeInput,
) {
  return instrumentServerAction(
    "changeBidCeilingAction",
    async (): Promise<ActionResult<z.infer<typeof bidCeilingViewSchema>>> => {
      const denied = await denyUnlessAdminCapability(
        target.kind === "platform" ? PLATFORM_ADMIN_ACCESS : SALES_ACCESS,
      );
      if (denied) return denied;
      const path = pathFor(target);
      if (!path) return actionFailure("We couldn't find that record.", undefined, 404);
      const reason = input.reason.trim();
      if (reason.length < REASON_MIN) {
        const message = "Enter a reason of at least 3 characters.";
        return actionFailure(message, { reason: [message] }, 400);
      }
      const res = await authedServerFetch(path, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ceiling: input.ceiling, reason }),
      });
      if (res.ok) {
        const body: unknown = await res.json().catch(() => null);
        const view = bidCeilingViewSchema.safeParse(
          body && typeof body === "object" && "data" in body ? body.data : null,
        );
        if (target.kind === "lot") revalidatePath(`/admin/lots/${target.id}`, "layout");
        else if (target.kind === "sale") revalidatePath(`/admin/sales/${target.id}`, "layout");
        else revalidatePath("/admin/settings/bidding");
        return view.success ? actionSuccess(view.data) : actionSuccess();
      }
      if (await isStaffStepUpResponse(res)) return stepUpRequiredFailure();
      const refusal = await readRefusal(res);
      return actionFailure(
        refusal.message,
        refusal.code?.startsWith("ceiling_") ? { ceiling: [refusal.message] } : undefined,
        res.status,
        refusal.code,
        refusal.details,
      );
    },
  );
}
