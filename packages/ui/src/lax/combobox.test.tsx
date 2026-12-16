import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { axeViolations } from "../test/axe.js";
import { Combobox, type ComboboxOption } from "./combobox.js";
import { Field } from "./field.js";

const countries: ComboboxOption[] = [
  { value: "gb", label: "United Kingdom", keywords: "britain england", shortLabel: "+44" },
  { value: "fr", label: "France", shortLabel: "+33" },
  { value: "de", label: "Germany", shortLabel: "+49" },
  { value: "xx", label: "Closed country", disabled: true },
];

function Controlled({
  initial = "",
  ...rest
}: { initial?: string } & Partial<Parameters<typeof Combobox>[0]>) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <Combobox
        aria-label="Country"
        value={value}
        onValueChange={setValue}
        options={countries}
        placeholder="Choose a country"
        {...rest}
      />
      <output data-testid="value">{value}</output>
    </>
  );
}

const trigger = () => screen.getByRole("combobox", { name: "Country" });

describe("Combobox", () => {
  it("points aria-controls at an element that exists, only while open", async () => {
    render(<Controlled />);
    expect(trigger()).not.toHaveAttribute("aria-controls");
    fireEvent.click(trigger());
    await waitFor(() => expect(trigger()).toHaveAttribute("aria-controls"));
    const id = trigger().getAttribute("aria-controls") ?? "";
    expect(document.getElementById(id)).not.toBeNull();
  });

  it("shows the placeholder, then the chosen label, on a combobox trigger", () => {
    const { rerender } = render(<Controlled />);
    expect(trigger()).toHaveTextContent("Choose a country");
    expect(trigger()).toHaveAttribute("aria-expanded", "false");
    expect(trigger()).toHaveAttribute("aria-haspopup", "listbox");
    rerender(<Controlled key="b" initial="fr" />);
    expect(trigger()).toHaveTextContent("France");
  });

  it("opens a search box and a listbox of options, with the chosen one marked", () => {
    render(<Controlled initial="fr" />);
    fireEvent.click(trigger());
    expect(trigger()).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("combobox", { name: "Choose a country" })).toHaveFocus();
    const options = screen.getAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual([
      "United Kingdom",
      "France",
      "Germany",
      "Closed country",
    ]);
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    expect(options[3]).toHaveAttribute("aria-disabled", "true");
  });

  it("filters on the label and on keywords, and says when nothing matches", () => {
    render(<Controlled emptyLabel="No country found" />);
    fireEvent.click(trigger());
    const search = screen.getByPlaceholderText("Search…");
    fireEvent.change(search, { target: { value: "england" } });
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["United Kingdom"]);
    fireEvent.change(search, { target: { value: "zzz" } });
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
    expect(screen.getByText("No country found")).toBeInTheDocument();
  });

  it("chooses with a click, closes, and returns focus to the trigger", async () => {
    render(<Controlled />);
    fireEvent.click(trigger());
    fireEvent.click(screen.getByRole("option", { name: "Germany" }));
    expect(screen.getByTestId("value").textContent).toBe("de");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(trigger()).toHaveTextContent("Germany");
    await waitFor(() => expect(trigger()).toHaveFocus());
  });

  it("walks the list with the arrow keys and chooses with Enter", () => {
    render(<Controlled />);
    fireEvent.click(trigger());
    const search = screen.getByPlaceholderText("Search…");
    expect(screen.getByRole("option", { name: "United Kingdom" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    fireEvent.keyDown(search, { key: "ArrowDown" });
    expect(screen.getByRole("option", { name: "France" })).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(search, { key: "Enter" });
    expect(screen.getByTestId("value").textContent).toBe("fr");
  });

  it("does not choose a disabled option", () => {
    const onValueChange = vi.fn();
    render(
      <Combobox aria-label="Country" value="" onValueChange={onValueChange} options={countries} />,
    );
    fireEvent.click(trigger());
    fireEvent.click(screen.getByRole("option", { name: "Closed country" }));
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("closes on Escape without changing the value", async () => {
    render(<Controlled initial="gb" />);
    fireEvent.click(trigger());
    fireEvent.keyDown(screen.getByPlaceholderText("Search…"), { key: "Escape" });
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(screen.getByTestId("value").textContent).toBe("gb");
    await waitFor(() => expect(trigger()).toHaveFocus());
  });

  it("compact shows the short label on a bare trigger", () => {
    render(<Controlled initial="gb" compact />);
    expect(trigger()).toHaveTextContent("+44");
    expect(trigger()).not.toHaveTextContent("United Kingdom");
    expect(trigger().className).not.toContain("border");
  });

  it("draws the field box, in the same tokens as the text input", () => {
    render(<Controlled />);
    for (const c of [
      "rounded-lax-control",
      "border-lax-control-edge",
      "bg-lax-surface",
      "h-lax-control-md",
      "lax-target",
    ]) {
      expect(trigger().className).toContain(c);
    }
  });

  it("reads its id, label, hint and error from a Field", () => {
    render(
      <Field label="Country" description="Where the lot is" error="Choose a country">
        <Combobox value="" onValueChange={vi.fn()} options={countries} />
      </Field>,
    );
    const box = screen.getByRole("combobox", { name: "Country" });
    expect(box).toHaveAttribute("aria-invalid", "true");
    expect(box).toHaveAttribute("aria-required", "true");
    const describedBy = (box.getAttribute("aria-describedby") ?? "").split(" ");
    expect(describedBy).toHaveLength(2);
    expect(document.getElementById(describedBy[1] as string)).toHaveTextContent("Choose a country");
    expect(box.id).toBeTruthy();
    expect(screen.getByText("Country")).toHaveAttribute("for", box.id);
  });

  it("can be disabled, and passes busy and describedby through", () => {
    render(<Controlled disabled aria-busy aria-describedby="hint" />);
    expect(trigger()).toBeDisabled();
    expect(trigger()).toHaveAttribute("aria-busy", "true");
    expect(trigger()).toHaveAttribute("aria-describedby", "hint");
    fireEvent.click(trigger());
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("keeps a long label on one truncated line in the trigger", () => {
    render(
      <Combobox
        aria-label="Country"
        value="x"
        onValueChange={vi.fn()}
        options={[{ value: "x", label: "The Democratic Republic of a Very Long Country Name" }]}
      />,
    );
    expect(trigger().firstElementChild?.className).toContain("truncate");
  });

  it("has no axe violations open", async () => {
    render(<Controlled initial="fr" />);
    fireEvent.click(trigger());
    expect(await axeViolations(document.body)).toEqual([]);
  });
});
