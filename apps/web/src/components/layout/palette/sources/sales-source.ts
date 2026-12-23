import type { PaletteSource } from "@/components/layout/palette/types";
import { type SaleSearchRow, saleSearchHint } from "@/lib/admin/sales/sale-search-hint";
import { paletteJsonFetch } from "@/lib/data/http/palette-search.client";

const LIMIT = 5;

type SalePaletteRow = SaleSearchRow & { sale: { id: string; title: string } };

export const salesPaletteSource: PaletteSource = {
  id: "sales",
  heading: "Sales",
  enabled: true,
  async search(query) {
    const q = query.trim();
    if (q.length < 2) return [];
    const qs = new URLSearchParams({ q, limit: String(LIMIT), offset: "0" });
    const body = await paletteJsonFetch<{ data: SalePaletteRow[] }>("/sales", qs);
    if (!body) return [];
    const now = new Date();
    return body.data.map((row) => ({
      id: `sale-${row.sale.id}`,
      href: `/admin/sales/${row.sale.id}`,
      label: row.sale.title,
      hint: saleSearchHint(row, now),
      kind: "record" as const,
    }));
  },
};
