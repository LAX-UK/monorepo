import {
  adminCreateSavedViewAction,
  adminDeleteSavedViewAction,
  adminRenameSavedViewAction,
  adminReorderSavedViewsAction,
} from "@/lib/actions/admin/admin-saved-views";
import { fetchSavedViews } from "@/lib/admin/saved-views/fetch-saved-views.client";
import type { ActionResult } from "@/lib/forms/form-result";
import {
  type SavedView,
  SavedViewsError,
  type SavedViewsPort,
  savedViewsFailure,
} from "@auction/staff-ui";
import type { AdminSavedViewListKey } from "@auction/validators";

/** The Bid API's codes for saved views, as the staff kit names them. */
const ERROR_CODES = {
  duplicate_label: "duplicate",
  limit_reached: "limit",
  order_changed: "stale",
} as const;

/** The value of a successful action, or the kit's error for a failed one. */
function unwrap<T>(result: ActionResult<T>): T | undefined {
  if (result.ok) return result.data;
  const code = result.errorCode ? ERROR_CODES[result.errorCode as keyof typeof ERROR_CODES] : null;
  if (code) throw new SavedViewsError(code, result.error);
  if (result.status === 404) throw savedViewsFailure.missing();
  throw savedViewsFailure.unknown();
}

async function call<T>(run: () => Promise<ActionResult<T>>): Promise<T | undefined> {
  let result: ActionResult<T>;
  try {
    result = await run();
  } catch {
    throw savedViewsFailure.unreachable();
  }
  return unwrap(result);
}

/**
 * One Bid admin list's saved views, stored by the Bid API: read through a GET route, and changed
 * through server actions, which run only when staff ask for a change.
 */
export function createSavedViewsPort(listKey: AdminSavedViewListKey): SavedViewsPort {
  return {
    async load() {
      return (await call(() => fetchSavedViews(listKey))) ?? [];
    },
    async create({ label, query }) {
      const view = await call(() => adminCreateSavedViewAction({ listKey, label, query }));
      if (!view) throw savedViewsFailure.unknown();
      return view satisfies SavedView;
    },
    async rename(id, label) {
      const view = await call(() => adminRenameSavedViewAction(id, { label }));
      if (!view) throw savedViewsFailure.unknown();
      return view;
    },
    async reorder(ids) {
      await call(() => adminReorderSavedViewsAction({ listKey, ids: [...ids] }));
    },
    async remove(id) {
      await call(() => adminDeleteSavedViewAction(id));
    },
  };
}
