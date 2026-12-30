import type { CategoryNode } from "@auction/types";

/**
 * The department each category belongs to: the name of its top-level ancestor, so a sale filed
 * under "Rolex" reads "Watches". Keyed by category id.
 */
export function departmentNamesById(tree: readonly CategoryNode[]): Map<string, string> {
  const names = new Map<string, string>();
  const visit = (node: CategoryNode, department: string) => {
    names.set(node.id, department);
    for (const child of node.children) visit(child, department);
  };
  for (const root of tree) visit(root, root.name);
  return names;
}

/** A department the Filter sheet offers: a top-level category that is not archived. */
export type DepartmentOption = { value: string; label: string };

/** The departments to filter by, in the order the category tree keeps. */
export function departmentOptions(tree: readonly CategoryNode[]): DepartmentOption[] {
  return tree
    .filter((root) => !root.archived)
    .map((root) => ({ value: root.id, label: root.name }));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The departments a link names (`department=id,id`); anything that is not an id is dropped. */
export function parseDepartmentIds(raw: string | string[] | undefined): string[] | undefined {
  const text = Array.isArray(raw) ? raw.join(",") : (raw ?? "");
  const ids = [
    ...new Set(
      text
        .split(",")
        .map((id) => id.trim().toLowerCase())
        .filter((id) => UUID.test(id)),
    ),
  ];
  return ids.length > 0 ? ids : undefined;
}
