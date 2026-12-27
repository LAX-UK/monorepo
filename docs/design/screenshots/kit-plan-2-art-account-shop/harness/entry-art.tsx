import { ArtworkCatalogueFilterBody } from "@/components/catalogue/artwork-catalogue-filter-body";
import { ArtHelpSearchBand } from "@/components/help/art-help-search-band";
import { ArtSearchForm } from "@/components/search/art-search-form";
import { ArtSearchSort } from "@/components/search/art-search-sort.client";
import { EMPTY_ARTWORK_CATALOGUE_DRAFT } from "@/lib/catalogue/artwork-catalogue-draft";
import { createRoot } from "react-dom/client";

const state = { q: "iris calder", tab: "available", sort: "priceAsc" } as never;

function Harness() {
  return (
    <main style={{ display: "grid", gap: 32, padding: 24, maxWidth: 900 }}>
      <section data-shot="search-box">
        <ArtSearchForm defaultValue="iris calder" />
      </section>
      <section data-shot="search-box-empty">
        <ArtSearchForm defaultValue="" />
      </section>
      <section data-shot="help-search">
        <ArtHelpSearchBand query="print sizes" titleAs="p" />
      </section>
      <section data-shot="sort">
        <ArtSearchSort state={state} />
      </section>
      <section data-shot="price" style={{ maxWidth: 360 }}>
        <ArtworkCatalogueFilterBody
          draft={{ ...EMPTY_ARTWORK_CATALOGUE_DRAFT, minPrice: "500", maxPrice: "2500" }}
          onDraftChange={() => undefined}
          categories={[]}
          artists={[]}
          mediumOptions={[]}
          saleStateOptions={[]}
        />
      </section>
    </main>
  );
}

createRoot(document.getElementById("root") as HTMLElement).render(<Harness />);
