import type { ActionResult } from "@/lib/forms/form-result";
import type { AdminSavedViewListKey } from "@auction/validators";
import { SAVED_VIEWS_ENDPOINT, type SavedViewRow } from "./saved-view-row";

/**
 * Reads one list's saved views with a plain GET. A server action here would run as each list
 * opens, and a row clicked while it is still running can leave the next page stuck until a reload.
 * Rejects only when the server cannot be reached or answers with something other than JSON.
 */
export async function fetchSavedViews(
  listKey: AdminSavedViewListKey,
): Promise<ActionResult<SavedViewRow[]>> {
  const url = `${SAVED_VIEWS_ENDPOINT}?${new URLSearchParams({ listKey })}`;
  const response = await fetch(url, { credentials: "same-origin", cache: "no-store" });
  return (await response.json()) as ActionResult<SavedViewRow[]>;
}
