import { buildListHref } from "@/lib/admin/admin-list-params";
import type { AccountingHref } from "@auction/staff-ui/finance";

export const ACCOUNTING_PATH = "/admin/finance/accounting";

/** A link to the page with some of its URL state changed; paging restarts unless it is changed. */
export const accountingHref: AccountingHref = (search, patch) => {
  const base = { ...search };
  // `organisation` is a retired filter: an old bookmark must not carry it into new links.
  for (const key of ["error", "success", "books", "organisation"]) delete base[key];
  return buildListHref(ACCOUNTING_PATH, base, {
    ...("offset" in patch ? {} : { offset: null }),
    ...patch,
  });
};
