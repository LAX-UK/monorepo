import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { Checkbox } from "./checkbox.js";
import { Field } from "./field.js";
import { RADIO_BOX_CLASS_FOR_TEST, Radio, RadioGroup } from "./radio-group.js";
import { RadioOption } from "./radio-option.js";

function Choices({
  onValueChange,
  disabledLast = false,
  layout,
}: {
  onValueChange?: (value: string) => void;
  disabledLast?: boolean;
  layout?: "vertical" | "horizontal";
}) {
  return (
    <RadioGroup
      aria-label="Delivery"
      defaultValue="collect"
      {...(layout ? { layout } : {})}
      {...(onValueChange ? { onValueChange } : {})}
    >
      <RadioOption value="collect" label="Collect" description="From the gallery, Mon to Fri." />
      <RadioOption value="courier" label="Courier" />
      <RadioOption value="post" label="Post" disabled={disabledLast} />
    </RadioGroup>
  );
}

describe("RadioGroup", () => {
  it("is a radio group of radios, named by their labels and described by their hints", () => {
    render(<Choices />);
    const group = screen.getByRole("radiogroup", { name: "Delivery" });
    expect(group).toHaveAttribute("aria-orientation", "vertical");
    const collect = screen.getByRole("radio", { name: "Collect" });
    expect(collect).toBeChecked();
    expect(collect).toHaveAccessibleDescription("From the gallery, Mon to Fri.");
    expect(screen.getByRole("radio", { name: "Courier" })).not.toBeChecked();
  });

  it("chooses from a click on the label", () => {
    const onValueChange = vi.fn();
    render(<Choices onValueChange={onValueChange} />);
    fireEvent.click(screen.getByText("Courier"));
    expect(onValueChange).toHaveBeenCalledWith("courier");
    expect(screen.getByRole("radio", { name: "Courier" })).toBeChecked();
  });

  it("chooses from a click on the empty part of the row, outside the radio and the text", () => {
    const onValueChange = vi.fn();
    render(<Choices onValueChange={onValueChange} />);
    const label = screen.getByText("Courier");
    // The label's ::after covers the row (the row is its positioned parent); the radio sits above it.
    expect(label.className).toContain("after:absolute after:inset-0");
    expect(label.closest("div")?.className).toContain("relative");
    fireEvent.click(label, { clientX: 300 });
    expect(onValueChange).toHaveBeenCalledWith("courier");
    expect(screen.getByRole("radio", { name: "Courier" })).toBeChecked();
  });

  it("moves the choice with the arrow keys, wrapping at the ends", async () => {
    const onValueChange = vi.fn();
    render(<Choices onValueChange={onValueChange} />);
    const collect = screen.getByRole("radio", { name: "Collect" });
    // Only the chosen radio can be tabbed to; the rest are reached with the arrow keys.
    expect(screen.getByRole("radio", { name: "Courier" })).toHaveAttribute("tabindex", "-1");
    expect(screen.getByRole("radio", { name: "Post" })).toHaveAttribute("tabindex", "-1");
    collect.focus();
    fireEvent.keyDown(collect, { key: "ArrowDown" });
    await waitFor(() => expect(screen.getByRole("radio", { name: "Courier" })).toBeChecked());
    expect(onValueChange).toHaveBeenLastCalledWith("courier");
    fireEvent.keyDown(screen.getByRole("radio", { name: "Courier" }), { key: "ArrowRight" });
    await waitFor(() => expect(screen.getByRole("radio", { name: "Post" })).toBeChecked());
    fireEvent.keyDown(screen.getByRole("radio", { name: "Post" }), { key: "ArrowDown" });
    await waitFor(() => expect(screen.getByRole("radio", { name: "Collect" })).toBeChecked());
    fireEvent.keyDown(screen.getByRole("radio", { name: "Collect" }), { key: "ArrowUp" });
    await waitFor(() => expect(screen.getByRole("radio", { name: "Post" })).toBeChecked());
  });

  it("skips a disabled option with the arrow keys and ignores a click on it", async () => {
    const onValueChange = vi.fn();
    render(<Choices disabledLast onValueChange={onValueChange} />);
    const courier = screen.getByRole("radio", { name: "Courier" });
    fireEvent.click(courier);
    courier.focus();
    fireEvent.keyDown(courier, { key: "ArrowDown" });
    await waitFor(() => expect(screen.getByRole("radio", { name: "Collect" })).toBeChecked());
    expect(onValueChange).not.toHaveBeenCalledWith("post");
    fireEvent.click(screen.getByRole("radio", { name: "Post" }));
    expect(screen.getByRole("radio", { name: "Post" })).toBeDisabled();
    expect(screen.getByRole("radio", { name: "Post" })).not.toBeChecked();
  });

  it("lays out vertically by default and in a wrapping row when horizontal", () => {
    const { rerender } = render(<Choices />);
    const group = screen.getByRole("radiogroup");
    expect(group.className).toContain("grid");
    rerender(<Choices layout="horizontal" />);
    expect(screen.getByRole("radiogroup")).toHaveAttribute("aria-orientation", "horizontal");
    expect(screen.getByRole("radiogroup").className).toContain("flex-wrap");
    // The same keys move the choice in a row: the radio pattern asks for all four arrows.
    const collect = screen.getByRole("radio", { name: "Collect" });
    collect.focus();
    fireEvent.keyDown(collect, { key: "ArrowDown" });
    return waitFor(() => expect(screen.getByRole("radio", { name: "Courier" })).toBeChecked());
  });

  it("is one size scale with the checkbox: its box, edge, focus ring and disabled look are shared", () => {
    render(
      <>
        <Checkbox aria-label="Box" />
        <RadioGroup aria-label="Group">
          <Radio value="a" aria-label="Round" />
        </RadioGroup>
      </>,
    );
    const box = screen.getByRole("checkbox").className;
    const round = screen.getByRole("radio").className;
    // Every token of the radio's box except the radius is the checkbox's own.
    for (const token of RADIO_BOX_CLASS_FOR_TEST.split(" ")) {
      expect(box.split(" ")).toContain(token);
      expect(round.split(" ")).toContain(token);
    }
    expect(round).toContain("rounded-full");
  });

  it("draws the dot larger at the client density", () => {
    render(
      <RadioGroup aria-label="Group" defaultValue="a">
        <Radio value="a" aria-label="Chosen" />
      </RadioGroup>,
    );
    const dot = screen.getByRole("radio").firstElementChild;
    expect(dot?.className).toContain("size-2");
    expect(dot?.className).toContain("in-data-[lax-density=client]:size-2.5");
  });
});

describe("RadioGroup in a Field", () => {
  it("is named by the field label and described by its hint and error, and marked invalid", () => {
    render(
      <Field label="Delivery" description="Choose how it arrives." error="Choose a delivery option">
        <RadioGroup>
          <RadioOption value="collect" label="Collect" />
          <RadioOption value="post" label="Post" />
        </RadioGroup>
      </Field>,
    );
    const group = screen.getByRole("radiogroup", { name: "Delivery" });
    expect(group).toHaveAttribute("aria-invalid", "true");
    expect(group).toHaveAttribute("aria-required", "true");
    expect(group).toHaveAccessibleDescription("Choose how it arrives. Choose a delivery option");
    // Each radio shows the invalid edge until one is chosen.
    for (const radio of screen.getAllByRole("radio")) {
      expect(radio).toHaveAttribute("data-invalid");
      expect(radio).not.toHaveAttribute("aria-invalid");
      expect(radio.className).toContain("data-invalid:data-[state=unchecked]:border-lax-danger");
    }
  });

  it("is valid with no error, and optional fields are not required", () => {
    render(
      <Field label="Delivery" optional>
        <RadioGroup>
          <RadioOption value="collect" label="Collect" />
        </RadioGroup>
      </Field>,
    );
    const group = screen.getByRole("radiogroup", { name: /Delivery/ });
    expect(group).not.toHaveAttribute("aria-invalid");
    expect(group).toHaveAttribute("aria-required", "false");
    expect(screen.getByRole("radio")).not.toHaveAttribute("data-invalid");
  });

  it("disables every option with a disabled field and reads their labels at the muted colour", () => {
    render(
      <Field label="Delivery" disabled>
        <RadioGroup>
          <RadioOption value="collect" label="Collect" />
        </RadioGroup>
      </Field>,
    );
    expect(screen.getByRole("radio")).toBeDisabled();
    expect(screen.getByText("Collect").className).toContain("text-lax-muted");
    expect(screen.getByText("Collect").className).toContain("cursor-not-allowed");
  });

  it("takes an invalid flag and aria-describedby without a Field", () => {
    render(
      <>
        <RadioGroup aria-label="Size" invalid aria-describedby="size-error">
          <RadioOption value="s" label="Small" />
        </RadioGroup>
        <p id="size-error">Pick a size</p>
      </>,
    );
    const group = screen.getByRole("radiogroup", { name: "Size" });
    expect(group).toHaveAttribute("aria-invalid", "true");
    expect(group).toHaveAccessibleDescription("Pick a size");
  });

  it("forwards a ref to the radio", () => {
    const ref = React.createRef<HTMLButtonElement>();
    render(
      <RadioGroup aria-label="Group">
        <RadioOption ref={ref} value="a" label="A" />
      </RadioGroup>,
    );
    expect(ref.current).toBe(screen.getByRole("radio"));
  });
});
