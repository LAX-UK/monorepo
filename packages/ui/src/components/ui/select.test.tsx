import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { axeViolations } from "../../test/axe.js";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "./select.js";

// jsdom lacks the pointer-capture API Radix Select reads.
beforeAll(() => {
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
});

type Props = {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  disabled?: boolean;
  triggerClassName?: string;
  variant?: "boxed" | "underline";
  contentClassName?: string;
};

function Fruit({ triggerClassName, variant, contentClassName, ...root }: Props) {
  return (
    <Select {...root}>
      <SelectTrigger
        aria-label="Fruit"
        {...(triggerClassName ? { className: triggerClassName } : {})}
        {...(variant ? { variant } : {})}
      >
        <SelectValue placeholder="Pick a fruit" />
      </SelectTrigger>
      <SelectContent {...(contentClassName ? { className: contentClassName } : {})}>
        <SelectGroup>
          <SelectLabel>Common</SelectLabel>
          <SelectItem value="apple">Apple</SelectItem>
          <SelectItem value="pear">Pear</SelectItem>
        </SelectGroup>
        <SelectSeparator />
        <SelectItem value="kiwi">Kiwi</SelectItem>
        <SelectItem value="fig" disabled>
          Fig
        </SelectItem>
      </SelectContent>
    </Select>
  );
}

const trigger = () => screen.getByRole("combobox", { name: "Fruit" });

async function open(key = "Enter") {
  act(() => trigger().focus());
  fireEvent.keyDown(trigger(), { key });
  return screen.findByRole("listbox");
}

describe("Select (components/ui)", () => {
  it("shows the placeholder on a collapsed combobox", () => {
    render(<Fruit />);
    expect(trigger()).toHaveTextContent("Pick a fruit");
    expect(trigger()).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it.each(["Enter", " ", "ArrowDown"])("opens with the %j key", async (key) => {
    render(<Fruit />);
    await open(key);
    // Radix hides the page behind an open select, the trigger included.
    expect(screen.getByRole("combobox", { name: "Fruit", hidden: true })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  it("lists options with the group label, and marks the disabled one", async () => {
    render(<Fruit />);
    await open();
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Apple",
      "Pear",
      "Kiwi",
      "Fig",
    ]);
    expect(screen.getByRole("option", { name: "Fig" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText("Common")).toBeInTheDocument();
    expect(screen.getByRole("group")).toBeInTheDocument();
  });

  it("chooses an option with the keyboard, closes, and shows it on the trigger", async () => {
    const onValueChange = vi.fn();
    render(<Fruit onValueChange={onValueChange} />);
    await open();
    const pear = screen.getByRole("option", { name: "Pear" });
    fireEvent.keyDown(pear, { key: "Enter" });
    expect(onValueChange).toHaveBeenCalledWith("pear");
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    expect(trigger()).toHaveTextContent("Pear");
    await waitFor(() => expect(trigger()).toHaveFocus());
  });

  it("moves between options with the arrow keys", async () => {
    render(<Fruit />);
    await open();
    const options = () => screen.getAllByRole("option");
    await waitFor(() => expect(options().some((o) => o === document.activeElement)).toBe(true));
    const start = options().indexOf(document.activeElement as HTMLElement);
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "ArrowDown" });
    await waitFor(() =>
      expect(options().indexOf(document.activeElement as HTMLElement)).toBe(start + 1),
    );
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "ArrowUp" });
    await waitFor(() =>
      expect(options().indexOf(document.activeElement as HTMLElement)).toBe(start),
    );
  });

  it("closes on Escape without choosing, returning focus to the trigger", async () => {
    const onValueChange = vi.fn();
    render(<Fruit onValueChange={onValueChange} />);
    await open();
    fireEvent.keyDown(screen.getByRole("listbox"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    expect(onValueChange).not.toHaveBeenCalled();
    await waitFor(() => expect(trigger()).toHaveFocus());
  });

  it("starts from defaultValue when uncontrolled", () => {
    render(<Fruit defaultValue="kiwi" />);
    expect(trigger()).toHaveTextContent("Kiwi");
  });

  it("follows value when controlled, changing only when the parent does", async () => {
    function Harness() {
      const [value, setValue] = useState("apple");
      return (
        <>
          <Fruit value={value} onValueChange={setValue} />
          <output data-testid="value">{value}</output>
        </>
      );
    }
    render(<Harness />);
    expect(trigger()).toHaveTextContent("Apple");
    await open();
    fireEvent.keyDown(screen.getByRole("option", { name: "Kiwi" }), { key: "Enter" });
    await waitFor(() => expect(trigger()).toHaveTextContent("Kiwi"));
    expect(screen.getByTestId("value").textContent).toBe("kiwi");
  });

  it("stays put when controlled and the parent ignores the change", async () => {
    render(<Fruit value="apple" onValueChange={() => {}} />);
    await open();
    fireEvent.keyDown(screen.getByRole("option", { name: "Pear" }), { key: "Enter" });
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    expect(trigger()).toHaveTextContent("Apple");
  });

  it("marks the chosen option selected", async () => {
    render(<Fruit defaultValue="pear" />);
    await open();
    expect(screen.getByRole("option", { name: "Pear" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("option", { name: "Apple" })).toHaveAttribute("aria-selected", "false");
  });

  it("does not open when disabled", () => {
    render(<Fruit disabled />);
    expect(trigger()).toBeDisabled();
    fireEvent.keyDown(trigger(), { key: "Enter" });
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("draws the chevron icon hidden from assistive technology", () => {
    render(<Fruit />);
    expect(trigger().querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("is boxed by default and drops the box for the underline variant", () => {
    const { rerender } = render(<Fruit />);
    expect(trigger()).toHaveClass("rounded-md", "border", "px-3");
    rerender(<Fruit variant="underline" />);
    expect(trigger()).toHaveClass("border-b", "rounded-none");
    expect(trigger()).not.toHaveClass("px-3");
  });

  it("merges a className on the trigger and on the content", async () => {
    render(<Fruit triggerClassName="w-40 h-10" contentClassName="max-h-40" />);
    expect(trigger()).toHaveClass("w-40", "h-10");
    expect(trigger()).not.toHaveClass("h-9");
    const listbox = await open();
    expect(listbox.closest("[data-lax-motion]")).toHaveClass("max-h-40", "rounded-md");
    expect(listbox.closest("[data-lax-motion]")).not.toHaveClass("max-h-96");
  });

  it("makes the page behind it inert while open and gives it back on close", async () => {
    render(
      <>
        <button type="button">Behind</button>
        <Fruit />
      </>,
    );
    await open();
    const behind = screen.getByText("Behind", { selector: "button" });
    await waitFor(() => expect(behind.closest("[inert]")).not.toBeNull());
    fireEvent.keyDown(screen.getByRole("listbox"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    expect(behind.closest("[inert]")).toBeNull();
  });

  it("has no accessibility violations closed", async () => {
    const { container } = render(<Fruit />);
    expect(await axeViolations(container)).toEqual([]);
  });
});
