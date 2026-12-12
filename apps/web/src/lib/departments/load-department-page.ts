import "server-only";

import { getServerLotCount, getServerLotReader } from "@/lib/catalog/catalog.server";
import { getServerCategoryReader } from "@/lib/data/http/categories.server";
import {
  DEPARTMENT_ROW_LIMIT,
  findDepartmentCategory,
  soldWorks,
} from "@/lib/departments/department-evidence";
import {
  DEPARTMENT_PAGE_SIZE,
  DEPARTMENT_STATUS_VIEWS,
  type DepartmentListing,
  type DepartmentStatusView,
} from "@/lib/departments/department-listing";
import type { Category, Lot } from "@auction/types";

/** Reads past the row's four so unsold lots never leave the row, or the cover, short. */
const SOLD_READ = DEPARTMENT_ROW_LIMIT * 3;

export type DepartmentLots = { ok: true; lots: Lot[]; hasNext: boolean } | { ok: false };

export type DepartmentPageData = {
  category: Category;
  listing: DepartmentLots;
  /** How many lots each view holds; null where the count could not be read. */
  counts: Record<DepartmentStatusView, number | null>;
  /** Sold lots, newest first, for the cover and the Recently sold row. */
  sold: Lot[];
};

async function readListing(category: Category, view: DepartmentListing): Promise<DepartmentLots> {
  const status = DEPARTMENT_STATUS_VIEWS.find((candidate) => candidate.id === view.view)?.status;
  try {
    const reader = await getServerLotReader();
    const rows = await reader.list({
      limit: DEPARTMENT_PAGE_SIZE + 1,
      offset: view.offset,
      sort: view.sort,
      categoryId: category.id,
      ...(status ? { status } : {}),
      ...(view.endingSoon ? { endingWithinHours: 24 } : {}),
    });
    return {
      ok: true,
      lots: rows.slice(0, DEPARTMENT_PAGE_SIZE),
      hasNext: rows.length > DEPARTMENT_PAGE_SIZE,
    };
  } catch (error) {
    console.error("[department] lots load failed", error);
    return { ok: false };
  }
}

async function readSold(category: Category): Promise<Lot[]> {
  try {
    const reader = await getServerLotReader();
    return await reader.list({
      status: "ended",
      categoryId: category.id,
      sort: "endedDesc",
      limit: SOLD_READ,
    });
  } catch (error) {
    console.error("[department] sold lots load failed", error);
    return [];
  }
}

async function readCounts(category: Category): Promise<DepartmentPageData["counts"]> {
  const counts = await Promise.all(
    DEPARTMENT_STATUS_VIEWS.map((view) =>
      getServerLotCount({ categoryId: category.id, status: view.status }),
    ),
  );
  return {
    "on-sale": counts[0] ?? null,
    upcoming: counts[1] ?? null,
    past: counts[2] ?? null,
  };
}

/**
 * A department's page data: its lots for the chosen view, how many each view holds, and what it
 * sold. `null` when the department has no category. A failed read of the lots is reported so the
 * page can say so instead of showing an empty department.
 */
export async function loadDepartmentPage(
  slug: string,
  listing: DepartmentListing,
): Promise<DepartmentPageData | null> {
  const categories = await (await getServerCategoryReader()).list().catch(() => []);
  const category = findDepartmentCategory(categories, slug);
  if (!category) return null;
  const [lots, counts, sold] = await Promise.all([
    readListing(category, listing),
    readCounts(category),
    readSold(category),
  ]);
  return { category, listing: lots, counts, sold };
}

/** Sold works for the row: the first four that sold and have a picture. */
export function recentlySoldRow(sold: readonly Lot[]): Lot[] {
  return soldWorks(
    sold.filter((lot) => lot.images[0]),
    DEPARTMENT_ROW_LIMIT,
  ).map((work) => work.lot);
}
