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
