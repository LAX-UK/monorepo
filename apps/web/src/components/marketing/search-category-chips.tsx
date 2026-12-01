import { MarketingChipStrip } from "@/components/marketing/marketing-chip-strip";
import type { SearchEndingWindow } from "@/lib/marketing/parse-search-params";
import { buildSearchQs } from "@/lib/marketing/search-qs";
import type { CatalogLayoutView } from "@/lib/preferences/view-cookie";
import type { Category, LotStatus } from "@auction/types";
import { FilterChipLink } from "@auction/ui/lax/filter-chip";
import { cn } from "@auction/ui/lib/utils";
import Link from "next/link";

/** Chips snap into place in the horizontal strip. */
const STRIP_ITEM = "snap-start";

export type SearchCategoryChipsProps = {
  categories: Category[];
  categoryId?: string | undefined;
  trimmed: string;
  sort: string;
  view: CatalogLayoutView;
  status?: LotStatus;
  ending?: SearchEndingWindow;
  /** Horizontal strip (toolbar / below bar) or vertical list (filter sheet). */
  layout?: "strip" | "list" | "bare";
  className?: string;
};

export function SearchCategoryChips({
  categories,
  categoryId,
  trimmed,
  sort,
  view,
  status,
  ending,
  layout = "strip",
  className,
}: SearchCategoryChipsProps) {
  if (categories.length === 0) return null;

  const qsBase = {
    offset: 0,
    q: trimmed,
    sort,
    view,
    ...(status ? { status } : {}),
    ...(ending ? { ending } : {}),
  };

  const chipLayout = layout === "list" ? "row" : "pill";

  const links = (
    <>
      <FilterChipLink
        href={`/search?${buildSearchQs(qsBase)}`}
        Link={Link}
        scroll={false}
        layout={chipLayout}
        selected={!categoryId}
        className={STRIP_ITEM}
      >
        All
      </FilterChipLink>
      {categories.map((c) => {
        const active = categoryId === c.id;
        return (
          <FilterChipLink
            key={c.id}
            href={`/search?${buildSearchQs({ ...qsBase, categoryId: c.id })}`}
            Link={Link}
            scroll={false}
            layout={chipLayout}
            selected={active}
            className={STRIP_ITEM}
          >
            {c.name}
          </FilterChipLink>
        );
      })}
    </>
  );

  if (layout === "list") {
    return (
      <nav aria-label="Categories" className={cn("flex flex-col gap-2", className)}>
        {links}
      </nav>
    );
  }

  if (layout === "bare") {
    return <>{links}</>;
  }

  return (
    <MarketingChipStrip aria-label="Categories" {...(className ? { className } : {})}>
      {links}
    </MarketingChipStrip>
  );
}
