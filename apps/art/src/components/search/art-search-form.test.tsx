// @vitest-environment jsdom
import { act } from "react";
import { type Root, createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ArtSearchForm } from "./art-search-form";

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

describe("ArtSearchForm", () => {
  it("names the search field with a screen-reader-only label", async () => {
    await act(async () => {
      root.render(<ArtSearchForm defaultValue="" />);
    });
    const label = host.querySelector("label") as HTMLLabelElement;
    expect(label.htmlFor).toBe("art-search-query");
    expect(label.className).toContain("sr-only");
    expect(label.textContent).toBe("Search artists, artworks, exhibitions and stories");
    expect(host.querySelector("#art-search-query")?.getAttribute("name")).toBe("q");
  });

  it("offers a Clear link back to the empty search only when there is a query", async () => {
    await act(async () => {
      root.render(<ArtSearchForm defaultValue="" />);
    });
    expect(host.querySelector('a[aria-label="Clear search"]')).toBeNull();
    await act(async () => {
      root.render(<ArtSearchForm defaultValue="light" />);
    });
    const clear = host.querySelector('a[aria-label="Clear search"]') as HTMLAnchorElement;
    expect(clear.getAttribute("href")).toBe("/search");
    expect(clear.className).toContain("rounded-full");
  });
});
