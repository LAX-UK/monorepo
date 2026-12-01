import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SortMenu } from "./list-toolbar.js";
import { SortButton } from "./sort-button.js";

const options = [
  { value: "lot", label: "Lot order" },
  { value: "priceDesc", label: "Price: high to low" },
] as const;

describe("SortMenu", () => {
  it("names the current order on the button", () => {
    render(<SortMenu value="priceDesc" onValueChange={() => {}} options={options} />);
    const button = screen.getByRole("button", { name: "Sort: Price: high to low" });
    expect(button).toHaveTextContent("Price: high to low");
  });

  it("can open on mount and reports the chosen order", async () => {
    const onValueChange = vi.fn();
    render(<SortMenu value="lot" onValueChange={onValueChange} options={options} defaultOpen />);
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "Price: high to low" }));
    expect(onValueChange).toHaveBeenCalledWith("priceDesc");
  });

  it("focuses the button on mount when asked to", () => {
    render(<SortMenu value="lot" onValueChange={() => {}} options={options} autoFocus />);
    expect(screen.getByRole("button", { name: "Sort: Lot order" })).toHaveFocus();
  });

  it("is drawn like the stand-in button, so nothing moves when it replaces it", () => {
    const { container } = render(
      <>
        <SortButton label="Lot order" />
        <SortMenu value="lot" onValueChange={() => {}} options={options} />
      </>,
    );
    const [standIn, real] = Array.from(container.querySelectorAll("button"));
    expect(real?.className).toBe(standIn?.className);
  });
});
