import type { AdminSavedViewDto } from "@auction/validators";

/** What the browser needs of a view; the owner and list are implied by who asks. */
export type SavedViewRow = Pick<AdminSavedViewDto, "id" | "label" | "query">;

export const toSavedViewRow = ({ id, label, query }: AdminSavedViewDto): SavedViewRow => ({
  id,
  label,
  query,
});

/** Where the browser reads one list's saved views: a plain GET, never a server action. */
export const SAVED_VIEWS_ENDPOINT = "/api/admin/saved-views";
