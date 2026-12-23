import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { QuickLookPriceBlock } from "./quick-look-price";
import type { LotQuickLookVM } from "./types";

afterEach(cleanup);

const vm = (extra: Partial<LotQuickLookVM>): LotQuickLookVM =>
  ({
    id: "l1",
    href: "/lot/x/l1",
    title: "Screenprint",
    subtitle: "",
    imageUrl: null,
    imageAlt: "Screenprint",
    status: "ended",
    currentBidLabel: "Bidding",
    currentBidValue: "On ATG",
    external: true,
    ...extra,
  }) as LotQuickLookVM;

describe("quick look price block for a lot run on ATG", () => {
  it("marks the partner line with the decorative outbound arrow, as the lot card does", () => {
    render(<QuickLookPriceBlock vm={vm({ currentBidOutbound: true })} view={null} />);
    const value = screen.getByText("On ATG");
    expect(value.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("draws no arrow on a line that stays on lax bid", () => {
    render(<QuickLookPriceBlock vm={vm({ currentBidValue: "£4,200" })} view={null} />);
    expect(screen.getByText("£4,200").querySelector("svg")).toBeNull();
  });
});
