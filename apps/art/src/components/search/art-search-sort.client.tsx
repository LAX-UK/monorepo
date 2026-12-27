"use client";

import { ARTWORK_SORT_OPTIONS } from "@/lib/catalogue/artwork-catalogue-filter-config";
import type { ArtworkCatalogueSort } from "@/lib/catalogue/artwork-catalogue-params";
import { type SearchUrlState, searchFilterHref } from "@/lib/search/search-params";
import { SelectMenu } from "@auction/ui/lax/select-menu";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

/** "Sorted by" control for the artwork tabs (Figma `826:14746`); sorting restarts paging. */
export function ArtSearchSort({ state }: { state: SearchUrlState }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex items-center gap-1" data-testid="art-search-sort">
      <span aria-hidden className="font-body text-xs text-on-surface-variant">
        Sorted by:
      </span>
      <SelectMenu
        label="Sorted by"
        value={state.sort}
        options={ARTWORK_SORT_OPTIONS}
        disabled={pending}
        onValueChange={(sort: ArtworkCatalogueSort) =>
          startTransition(() => router.push(searchFilterHref(state, { sort })))
        }
        className="border-transparent px-1 text-on-surface"
      />
    </div>
  );
}
