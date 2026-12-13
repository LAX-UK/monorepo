import { SELL_DEPARTMENT_GROUPS } from "@/lib/marketing/sell-departments";
import { sellIntakeHref } from "@/lib/marketing/sell-intake";
import { DEPARTMENTS, type Department, departmentBySlug } from "@auction/domain";

export const DEPARTMENT_PAGES_PATH = "/departments";

/** The address of a department's page: `/departments/paintings`. */
export function departmentPagePath(slug: string): string {
  return `${DEPARTMENT_PAGES_PATH}/${encodeURIComponent(slug)}`;
}

/** Slugs the sell page keeps out of public view until their categories exist (`hidden`). */
const HIDDEN_SLUGS: ReadonlySet<string> = new Set(
  SELL_DEPARTMENT_GROUPS.flatMap((group) => group.departments)
    .filter((department) => department.hidden && department.slug)
    .map((department) => department.slug as string),
);

/** The departments that have a page: the fourteen, less those hidden by default. */
export function browsableDepartments(): readonly Department[] {
  return DEPARTMENTS.filter((department) => !HIDDEN_SLUGS.has(department.slug));
}

/** The department behind `slug` when it has a page; `undefined` for an unknown or hidden one. */
export function browsableDepartment(slug: string): Department | undefined {
  const department = departmentBySlug(slug);
  return department && !HIDDEN_SLUGS.has(department.slug) ? department : undefined;
}

/**
 * Where a department's selling page is: its own landing page when it has one (`/sell/watches`),
 * else the submit form with the department chosen.
 */
export function departmentSellHref(slug: string): string {
  const landing = SELL_DEPARTMENT_GROUPS.flatMap((group) => group.departments).find(
    (department) => department.slug === slug,
  )?.landing;
  return landing ?? sellIntakeHref({ categorySlug: slug });
}

/** The department's name for running text: "Watches & clocks" is "watches and clocks". */
export function departmentNoun(label: string): string {
  return label.replace(/\s*&\s*/g, " and ").toLowerCase();
}
