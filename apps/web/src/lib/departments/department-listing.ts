import type { LotStatus } from "@auction/types";

/** The three views of a department's lots, in the order the segmented control shows them. */
export const DEPARTMENT_STATUS_VIEWS = [
  { id: "on-sale", label: "On sale", status: "active" },
  { id: "upcoming", label: "Upcoming", status: "scheduled" },
  { id: "past", label: "Past", status: "ended" },
] as const satisfies readonly { id: string; label: string; status: LotStatus }[];

export type DepartmentStatusView = (typeof DEPARTMENT_STATUS_VIEWS)[number]["id"];

export const DEPARTMENT_DEFAULT_VIEW: DepartmentStatusView = "on-sale";
export const DEPARTMENT_PAGE_SIZE = 24;

export type DepartmentSort = "endingAsc" | "createdDesc" | "endedDesc" | "hammerDesc";

/** The sorts each view offers; the first is its default. */
export const DEPARTMENT_SORTS: Record<
  DepartmentStatusView,
  readonly { value: DepartmentSort; label: string }[]
> = {
  "on-sale": [
    { value: "endingAsc", label: "Ending soon" },
    { value: "createdDesc", label: "Newest" },
  ],
  upcoming: [
    { value: "endingAsc", label: "Opening soon" },
    { value: "createdDesc", label: "Newest" },
  ],
  past: [
    { value: "endedDesc", label: "Latest" },
    { value: "hammerDesc", label: "Highest price" },
  ],
};

export type DepartmentListing = {
  view: DepartmentStatusView;
  sort: DepartmentSort;
  /** Only lots closing within 24 hours (on sale only). */
  endingSoon: boolean;
  offset: number;
};

type RawParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : value?.[0];
}

/** What the address asks for; anything unknown falls back to the default, never to an error. */
export function parseDepartmentListing(params: RawParams): DepartmentListing {
  const view =
    DEPARTMENT_STATUS_VIEWS.find((candidate) => candidate.id === first(params.status))?.id ??
    DEPARTMENT_DEFAULT_VIEW;
  const sorts = DEPARTMENT_SORTS[view];
  const sort = sorts.find((candidate) => candidate.value === first(params.sort)) ?? sorts[0];
  if (!sort) throw new Error(`No sorts for ${view}`);
  const offset = Math.max(0, Number.parseInt(first(params.offset) ?? "0", 10) || 0);
  return {
    view,
    sort: sort.value,
    endingSoon: view === "on-sale" && first(params.ending) === "24h",
    offset: offset - (offset % DEPARTMENT_PAGE_SIZE),
  };
}

/** The query string for a listing, leaving out what is the default so the address stays short. */
export function departmentListingQuery(listing: DepartmentListing): string {
  const query = new URLSearchParams();
  if (listing.view !== DEPARTMENT_DEFAULT_VIEW) query.set("status", listing.view);
  if (listing.sort !== DEPARTMENT_SORTS[listing.view][0]?.value) query.set("sort", listing.sort);
  if (listing.endingSoon) query.set("ending", "24h");
  if (listing.offset > 0) query.set("offset", String(listing.offset));
  const text = query.toString();
  return text ? `?${text}` : "";
}

/** The address of `path` showing `listing`. */
export function departmentListingHref(path: string, listing: DepartmentListing): string {
  return `${path}${departmentListingQuery(listing)}`;
}

/** Whether the listing differs from what a visitor sees first (the page is then not indexed). */
export function isFilteredListing(listing: DepartmentListing): boolean {
  return departmentListingQuery(listing) !== "";
}

/** A change to the listing that starts again from the first page. */
export function withListing(
  listing: DepartmentListing,
  change: Partial<Omit<DepartmentListing, "offset">>,
): DepartmentListing {
  const next = { ...listing, ...change, offset: 0 };
  const sorts = DEPARTMENT_SORTS[next.view];
  if (!sorts.some((candidate) => candidate.value === next.sort)) {
    next.sort = (sorts[0] as { value: DepartmentSort }).value;
  }
  if (next.view !== "on-sale") next.endingSoon = false;
  return next;
}
