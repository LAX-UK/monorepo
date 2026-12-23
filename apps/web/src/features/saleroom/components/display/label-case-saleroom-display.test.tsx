import { capsStyleInSource, elementsWithCapsStyle } from "@/test/label-case";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SaleroomDisplayOverlay } from "./saleroom-display-board";

/** The saleroom's large-screen display (TCM-14). Weight stays: it is TCM-15's documented exception. */
const DISPLAY_SOURCES = [
  "features/saleroom/components/display/saleroom-display-bid-feed.tsx",
  "features/saleroom/components/display/saleroom-display-board.tsx",
  "features/saleroom/components/display/saleroom-display-clock.tsx",
  "features/saleroom/components/display/saleroom-display-next-lot.tsx",
  "features/saleroom/components/display/saleroom-display-pairing.tsx",
  "features/saleroom/components/display/saleroom-display-standby.tsx",
];

const base = { overlay: null, flash: null, betweenLots: false, lastHammer: null } as const;

describe("saleroom display labels are sentence case (TCM-14)", () => {
  it("no display source sets capitals or caps tracking, except the spaced pairing code", () => {
    // The pairing code is typed in by hand on another device, so its characters stay spaced.
    expect(DISPLAY_SOURCES.flatMap(capsStyleInSource)).toEqual([
      "features/saleroom/components/display/saleroom-display-pairing.tsx: tracking-[0.35em]",
    ]);
  });

  it.each([
    ["fair warning", { ...base, overlay: { kind: "fair_warning" as const } }, "Fair warning"],
    ["sold", { ...base, flash: "sold" as const }, "Sold"],
    ["passed", { ...base, flash: "passed" as const }, "Passed"],
    ["between lots", { ...base, betweenLots: true }, "Between lots"],
  ])("the %s overlay reads as written", (_, props, text) => {
    const { container } = render(<SaleroomDisplayOverlay {...props} />);
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(elementsWithCapsStyle(container)).toEqual([]);
  });
});
