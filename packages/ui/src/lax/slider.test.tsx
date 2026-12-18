import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { axeViolations } from "../test/axe.js";
import { Field } from "./field.js";
import { Slider } from "./slider.js";

function Range({ onValueChange }: { onValueChange?: (v: number[]) => void }) {
  const [value, setValue] = useState([20, 80]);
  return (
    <Slider
      value={value}
      onValueChange={(next) => {
        setValue(next);
        onValueChange?.(next);
      }}
      thumbLabel={["Lowest price", "Highest price"]}
      getValueText={(v) => `£${v}`}
      min={0}
      max={100}
    />
  );
}

describe("Slider", () => {
  it("is a slider per thumb, each named, with its value and range", () => {
    render(<Range />);
    const [low, high] = screen.getAllByRole("slider");
    expect(low).toHaveAccessibleName("Lowest price");
    expect(high).toHaveAccessibleName("Highest price");
    expect(low).toHaveAttribute("aria-valuenow", "20");
    expect(low).toHaveAttribute("aria-valuemin", "0");
    expect(low).toHaveAttribute("aria-valuemax", "100");
    expect(low).toHaveAttribute("aria-valuetext", "£20");
    expect(high).toHaveAttribute("aria-valuenow", "80");
  });

  it("moves with the arrow keys, Home and End", () => {
    const onValueChange = vi.fn();
    render(<Range onValueChange={onValueChange} />);
    const [low, high] = screen.getAllByRole("slider") as HTMLElement[];
    low?.focus();
    fireEvent.keyDown(low as HTMLElement, { key: "ArrowRight" });
    expect(onValueChange).toHaveBeenLastCalledWith([21, 80]);
    fireEvent.keyDown(low as HTMLElement, { key: "Home" });
    expect(onValueChange).toHaveBeenLastCalledWith([0, 80]);
    fireEvent.keyDown(high as HTMLElement, { key: "End" });
    expect(onValueChange).toHaveBeenLastCalledWith([0, 100]);
  });

  it("draws the track, range and thumb on lax tokens with a 44px row and a larger thumb target", () => {
    const { container } = render(<Range />);
    const root = container.querySelector("[data-slot=slider]");
    expect(root?.className).toContain("min-h-lax-control-lg");
    expect(root?.className).toContain("touch-none");
    expect(container.querySelector("[data-slot=slider-track]")?.className).toContain(
      "bg-lax-line-strong",
    );
    expect(container.querySelector("[data-slot=slider-range]")?.className).toContain("bg-lax-ink");
    const thumb = container.querySelector("[data-slot=slider-thumb]");
    for (const c of ["border-lax-ink", "bg-lax-surface", "lax-focus", "after:-inset-3"]) {
      expect(thumb?.className).toContain(c);
    }
  });

  it("is named by the Field's label and described by its hint and error", () => {
    render(
      <Field label="Maximum bid" description="Between 0 and 100" error="Too high">
        <Slider defaultValue={[50]} />
      </Field>,
    );
    const thumb = screen.getByRole("slider", { name: "Maximum bid" });
    expect(thumb).toHaveAttribute("aria-invalid", "true");
    expect(thumb).toHaveAccessibleDescription("Between 0 and 100 Too high");
  });

  it("is disabled as a whole", () => {
    const { container } = render(<Slider defaultValue={[10]} disabled thumbLabel="Volume" />);
    expect(container.querySelector("[data-slot=slider]")).toHaveAttribute("data-disabled");
    expect(screen.getByRole("slider", { name: "Volume" })).toHaveAttribute("data-disabled");
  });

  it("works uncontrolled with a single value", () => {
    render(<Slider defaultValue={[30]} thumbLabel="Volume" />);
    expect(screen.getAllByRole("slider")).toHaveLength(1);
    fireEvent.keyDown(screen.getByRole("slider"), { key: "ArrowRight" });
    expect(screen.getByRole("slider")).toHaveAttribute("aria-valuenow", "31");
  });

  it("keeps aria-valuetext in step with the thumb when uncontrolled", () => {
    render(<Slider defaultValue={[30]} thumbLabel="Price" getValueText={(v) => `£${String(v)}`} />);
    expect(screen.getByRole("slider")).toHaveAttribute("aria-valuetext", "£30");
    fireEvent.keyDown(screen.getByRole("slider"), { key: "ArrowRight" });
    expect(screen.getByRole("slider")).toHaveAttribute("aria-valuetext", "£31");
  });

  it("has no axe violations", async () => {
    const { container } = render(<Range />);
    expect(await axeViolations(container)).toEqual([]);
  });
});
