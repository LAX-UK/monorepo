import "server-only";

import { getServerSessionUser } from "@/lib/data/http/session.server";
import { getWriteContainer } from "@/lib/data/write-container.server";
import {
  type ActionResult,
  actionFailure,
  actionSuccess,
  firstZodErrorMessage,
} from "@/lib/forms/form-result";
import { adminSavedViewListQuerySchema } from "@auction/validators";
import { type SavedViewRow, toSavedViewRow } from "./saved-view-row";

/**
 * The signed-in person's saved views for one list. The Bid API reads who that is from the session
 * and decides per list whether they may keep views for it; this only validates the input.
 */
export async function listSavedViews(input: unknown): Promise<ActionResult<SavedViewRow[]>> {
  if (!(await getServerSessionUser())) return actionFailure("Sign in required", undefined, 401);
  const parsed = adminSavedViewListQuerySchema.safeParse(input);
  if (!parsed.success) return actionFailure(firstZodErrorMessage(parsed.error), undefined, 400);
  const result = await getWriteContainer().adminSavedViews.list(parsed.data.listKey);
  return result.ok
    ? actionSuccess(result.data.map(toSavedViewRow))
    : actionFailure(result.message, undefined, result.status, result.code);
}
