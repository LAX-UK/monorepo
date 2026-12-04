import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LotCardLine } from "./lot-card-line";

const model = (over: object) =>
  ({
    label: "Starting bid",
    value: "£3,000",
    time: "none",
    startsAt: null,
    endsAt: null,
    ...over,
  }) as never;

describe("LotCardLine", () => {
  it("stacks the label above the value for a lot run on LAX Auctions, without truncating", () => {
    render(
      <LotCardLine
        model={model({ label: "On LAX Auctions", value: "Opens Sun 29 Nov", external: true })}
      />,
    );
    const label = screen.getByText("On LAX Auctions");
    const value = screen.getByText("Opens Sun 29 Nov");
    expect(label).toHaveClass("block");
    expect(value).toHaveClass("block");
    expect(label.parentElement).not.toHaveClass("truncate");
  });

  it("keeps a lot LAX runs on one truncating line", () => {
    render(<LotCardLine model={model({})} />);
    expect(screen.getByText("£3,000").parentElement).toHaveClass("truncate");
  });

  it("says Closing once the planned close has passed on a lot still open", () => {
    render(
      <LotCardLine
        model={model({
          label: "Current bid",
          time: "closes",
          endsAt: new Date(Date.now() - 3_600_000).toISOString(),
        })}
      />,
    );
    expect(screen.getAllByText("Closing").length).toBeGreaterThan(0);
  });
});
