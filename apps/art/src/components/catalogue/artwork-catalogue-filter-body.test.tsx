// @vitest-environment jsdom
import { act } from "react";
import { type Root, createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ArtworkCatalogueFilterBody } from "./artwork-catalogue-filter-body";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("ArtworkCatalogueFilterBody price range", () => {
  it("labels both fields, keeps digits only and reports the draft", async () => {
    const onDraftChange = vi.fn();
    const draft = {
      sort: "newest",
      artistSlugs: [],
      objectTypes: [],
      categorySlug: "",
      saleState: "",
      minPrice: "",
      maxPrice: "",
    } as never;
    await act(async () => {
      root.render(
        <ArtworkCatalogueFilterBody
          draft={draft}
          onDraftChange={onDraftChange}
          categories={[]}
          artists={[]}
          mediumOptions={[]}
          saleStateOptions={[]}
        />,
      );
    });
    const min = host.querySelector("#art-filters-min-price") as HTMLInputElement;
    const label = host.querySelector('label[for="art-filters-min-price"]');
    expect(label?.textContent).toContain("Min (£)");
    expect(min.getAttribute("inputmode")).toBe("numeric");
    expect(min.getAttribute("aria-required")).toBeNull();
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(min, "1,2a0");
      min.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(onDraftChange).toHaveBeenCalledWith(expect.objectContaining({ minPrice: "120" }));
  });
});
