import type { Sale } from "@auction/types";

/** At most this many tiles per department while another department has a candidate in the window. */
export const MENU_DEPARTMENT_CAP = 2;

/** A department's display name by category id (built from the public categories). */
export type MenuDepartmentLookup = ReadonlyMap<string, string>;

/** A sale's department: the display name of its first category, or null when unknown. */
export function menuDepartmentOf(
  sale: Pick<Sale, "categoryIds" | "categoryId">,
  departments: MenuDepartmentLookup,
): string | null {
  const first = sale.categoryIds?.[0] ?? sale.categoryId;
  return (first && departments.get(first)) || null;
}

/**
 * Department balance (design HM5). Takes up to `room` items, in the order given, with at most
 * {@link MENU_DEPARTMENT_CAP} per department while an item of another department lies inside the
 * window; places the cap leaves empty fill by order. The result keeps the order given.
 */
export function balanceByDepartment<T>(
  ordered: readonly T[],
  room: number,
  options: { department: (item: T) => string | null; inWindow: (item: T) => boolean },
): T[] {
  if (room <= 0) return [];
  const taken = new Set<T>();
  const perDepartment = new Map<string, number>();
  let anonymous = 0;
  for (const item of ordered.filter(options.inWindow)) {
    if (taken.size >= room) break;
    const key = options.department(item) ?? `none:${anonymous++}`;
    const count = perDepartment.get(key) ?? 0;
    if (count >= MENU_DEPARTMENT_CAP) continue;
    perDepartment.set(key, count + 1);
    taken.add(item);
  }
  for (const item of ordered) {
    if (taken.size >= room) break;
    taken.add(item);
  }
  return ordered.filter((item) => taken.has(item));
}
