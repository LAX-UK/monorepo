import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LotWayfinding, lotPositionText, lotWayfindingText } from "./lot-wayfinding";

describe("lot wayfinding text", () => {
  it("labels the sale position as a position, never as a lot number", () => {
    expect(lotPositionText("79 / 151")).toBe("79 of 151");
    expect(lotPositionText(null)).toBeNull();
  });

  it("leads with the real lot number, then the position", () => {
    expect(lotWayfindingText(86, "79 / 151")).toBe("Lot 86 · 79 of 151");
  });

  it("keeps whichever part it has", () => {
    expect(lotWayfindingText(86, null)).toBe("Lot 86");
    expect(lotWayfindingText(null, "12 / 151")).toBe("12 of 151");
    expect(lotWayfindingText(undefined, null)).toBeNull();
  });
});

describe("LotWayfinding", () => {
  it("never reads the position in the sale as the lot number", () => {
    render(
      <LotWayfinding
        backHref="/sales/x/1"
        backLabel="Back to the sale"
        prevHref="/lot/a"
        nextHref="/lot/b"
        positionLabel="79 / 151"
        lotNumber={86}
      />,
    );
    expect(screen.getByText("Lot 86 · 79 of 151")).toBeInTheDocument();
    expect(screen.queryByText(/Lot 79/)).toBeNull();
  });
});
