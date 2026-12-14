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
  it("stacks the label above the value for a lot run on ATG, without truncating", () => {
    render(
      <LotCardLine model={model({ label: "On ATG", value: "Opens Sun 29 Nov", external: true })} />,
    );
    const label = screen.getByText("On ATG");
    const value = screen.getByText("Opens Sun 29 Nov");
    expect(label).toHaveClass("block");
    expect(value).toHaveClass("block");
    expect(label.parentElement).not.toHaveClass("truncate");
  });

  it("marks an open lot's value with the outbound arrow, decorative", () => {
    const { container } = render(
      <LotCardLine
        model={model({ label: "Bidding", value: "On ATG", external: true, outbound: true })}
      />,
    );
    expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(screen.getByText("On ATG")).toHaveClass("block");
  });

  it("leaves the arrow off a value that is only a date", () => {
    const { container } = render(
      <LotCardLine model={model({ label: "On ATG", value: "Opens Sun 29 Nov", external: true })} />,
    );
    expect(container.querySelector("svg")).toBeNull();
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
