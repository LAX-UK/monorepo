import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LotCardFigures } from "./lot-card-figures";

const model = (over: object) =>
  ({
    label: "Bidding",
    value: "On LAX Auctions",
    time: "none",
    startsAt: null,
    endsAt: null,
    ...over,
  }) as never;

describe("LotCardFigures", () => {
  it("puts the estimate first, then the price line", () => {
    const { container } = render(<LotCardFigures estimate="£4,500 – £6,500" model={model({})} />);
    const text = container.textContent ?? "";
    expect(text.indexOf("Estimate")).toBeLessThan(text.indexOf("On LAX Auctions"));
  });

  it("leads with the hammer of a sold lot run on ATG, then the estimate", () => {
    const { container } = render(
      <LotCardFigures
        estimate="£4,500 – £6,500"
        model={model({ label: "Sold", value: "£9,200 hammer", external: true })}
      />,
    );
    const text = container.textContent ?? "";
    expect(text.indexOf("£9,200 hammer")).toBeLessThan(text.indexOf("Estimate"));
    expect(screen.getByText("£4,500 – £6,500")).toBeInTheDocument();
  });

  it("keeps the estimate first when a lot LAX runs is sold", () => {
    const { container } = render(
      <LotCardFigures
        estimate="£4,500 – £6,500"
        model={model({ label: "Sold for", value: "£9,200" })}
      />,
    );
    const text = container.textContent ?? "";
    expect(text.indexOf("Estimate")).toBeLessThan(text.indexOf("£9,200"));
  });
});
