import type { PaletteItem } from "@/components/layout/palette/types";

export function buildActionPaletteItems(query: string): PaletteItem[] {
  const q = query.trim();
  if (!q) return [];

  const actionItems: PaletteItem[] = [
    {
      id: "action-search-all",
      href: `/search?q=${encodeURIComponent(q)}`,
      label: `Search all lots for "${q}"`,
    },
  ];

  return actionItems;
}
