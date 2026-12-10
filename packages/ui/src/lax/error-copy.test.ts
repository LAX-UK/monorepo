import type { LaxBrandProduct } from "@auction/branding";
import { describe, expect, it } from "vitest";
import {
  ERROR_STATE_COPY,
  TRY_AGAIN_IN_A_MOMENT,
  errorPageDescription,
  homePageLinkLabel,
} from "./error-copy.js";

const PRODUCTS: readonly LaxBrandProduct[] = ["bid", "shop", "art", "account"];

function allStrings(): string[] {
  const { retry, ...states } = ERROR_STATE_COPY;
  return [
    retry,
    ...Object.values(states).flatMap((state) => [state.title, state.description]),
    ...PRODUCTS.flatMap((product) => [errorPageDescription(product), homePageLinkLabel(product)]),
  ];
}

describe("error state copy", () => {
  it("never says Please, uses curly apostrophes and no spelled-out negatives", () => {
    for (const text of allStrings()) {
      expect(text).not.toMatch(/\bplease\b/i);
      expect(text).not.toContain("'");
      expect(text).not.toMatch(/\b(could not|cannot|can not|is not|do not)\b/i);
    }
  });

  it("ends every retryable failure the same way", () => {
    expect(TRY_AGAIN_IN_A_MOMENT).toBe("Try again in a moment.");
    expect(ERROR_STATE_COPY.error.description.endsWith(TRY_AGAIN_IN_A_MOMENT)).toBe(true);
    expect(ERROR_STATE_COPY.unavailable.description.endsWith(TRY_AGAIN_IN_A_MOMENT)).toBe(true);
    for (const product of PRODUCTS) {
      expect(errorPageDescription(product).endsWith(TRY_AGAIN_IN_A_MOMENT)).toBe(true);
    }
  });

  it("names each product the way branding writes it", () => {
    expect(errorPageDescription("art")).toBe("We couldn’t load lax art. Try again in a moment.");
    expect(homePageLinkLabel("bid")).toBe("Go to the lax bid home page");
    expect(homePageLinkLabel("shop")).toBe("Go to the lax shop home page");
    expect(homePageLinkLabel("art")).toBe("Go to the lax art home page");
    expect(homePageLinkLabel("account")).toBe("Go to the lax account home page");
  });
});
