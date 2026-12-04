"use server";

import { readApiError } from "@/lib/actions/_utils";
import { denyUnlessAdminCapability } from "@/lib/auth/assert-admin-action-capability";
import { getWriteContainer } from "@/lib/data/write-container.server";
import {
  type ActionResult,
  actionFailure,
  actionSuccess,
  firstZodErrorMessage,
} from "@/lib/forms/form-result";
import { SALEROOM_ACCESS } from "@/lib/navigation/staff-nav-access";
import { instrumentServerAction } from "@/lib/observability/instrument-server-action";
import type { AdminPaddleChangeResult } from "@/lib/services/interfaces/admin-paddle-service";
import { paddleNumberSchema } from "@auction/validators";
import { z } from "zod";

const paddleRegistrationActionForm = z.object({
  saleId: z.string().uuid(),
  registrationId: z.string().uuid(),
});

const paddleChangeForm = paddleRegistrationActionForm.extend({
  paddleNumber: paddleNumberSchema.optional(),
});

/** Gives a bidder a different paddle: the number typed, or the next one never used in the sale. */
export async function adminChangePaddleResultAction(
  input: unknown,
): Promise<ActionResult<AdminPaddleChangeResult>> {
  return instrumentServerAction("adminChangePaddleResultAction", async () => {
    const denied = await denyUnlessAdminCapability(SALEROOM_ACCESS);
    if (denied) return denied;

    const parsed = paddleChangeForm.safeParse(input);
    if (!parsed.success) {
      return actionFailure(firstZodErrorMessage(parsed.error));
    }

    const { saleId, registrationId, paddleNumber } = parsed.data;
    const res = await getWriteContainer().adminPaddle.changePaddle(
      saleId,
      registrationId,
      paddleNumber,
    );
    if (!res.ok) {
      return actionFailure(
        readApiError(res.body, "Paddle change failed"),
        undefined,
        res.status,
        res.code,
      );
    }
    return actionSuccess(res.data);
  });
}

/** Marks a checked-in bidder as not arrived. They keep their paddle. */
export async function adminUndoCheckInResultAction(
  input: unknown,
): Promise<ActionResult<{ ok: true }>> {
  return instrumentServerAction("adminUndoCheckInResultAction", async () => {
    const denied = await denyUnlessAdminCapability(SALEROOM_ACCESS);
    if (denied) return denied;

    const parsed = paddleRegistrationActionForm.safeParse(input);
    if (!parsed.success) {
      return actionFailure(firstZodErrorMessage(parsed.error));
    }

    const { saleId, registrationId } = parsed.data;
    const res = await getWriteContainer().adminPaddle.undoCheckIn(saleId, registrationId);
    if (!res.ok) {
      return actionFailure(
        readApiError(res.body, "Undo check-in failed"),
        undefined,
        res.status,
        res.code,
      );
    }
    return actionSuccess(res.data);
  });
}
