import {
  departmentListingHref,
  parseDepartmentListing,
} from "@/lib/departments/department-listing";
import { browsableDepartment, departmentPagePath } from "@/lib/departments/department-pages";
import type { Category } from "@auction/types";

type RawParams = Record<string, string | string[] | undefined>;

/** The department view each catalogue status stands for; the other statuses have none. */
const VIEW_OF_STATUS: Record<string, string> = {
  active: "on-sale",
  scheduled: "upcoming",
  ended: "past",
};

function first(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : value?.[0];
}

/**
 * Where an old department browse address (`/search?categoryId=…`) now lives: the department's
 * page, carrying the status, sort, ending window and page when they mean the same there. `null`
 * when the address is a real search (it has words), names no department, or names a department
 * hidden by default, which keeps the catalogue search.
 */
export function departmentBrowseRedirect(
  params: RawParams,
  categories: readonly Category[],
): string | null {
  const categoryId = first(params.categoryId);
  if (!categoryId || first(params.q)?.trim()) return null;
  const category = categories.find((candidate) => candidate.id === categoryId);
  if (!category || category.archived || !browsableDepartment(category.slug)) return null;

  const status = first(params.status);
  const listing = parseDepartmentListing({
    ...(status && VIEW_OF_STATUS[status] ? { status: VIEW_OF_STATUS[status] } : {}),
    ...(params.sort ? { sort: params.sort } : {}),
    ...(params.ending ? { ending: params.ending } : {}),
    ...(params.offset ? { offset: params.offset } : {}),
  });
  return departmentListingHref(departmentPagePath(category.slug), listing);
}
