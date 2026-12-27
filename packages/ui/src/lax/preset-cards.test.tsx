import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { axeViolations } from "../test/axe.js";
import { PresetCards, type PresetOption } from "./preset-cards.js";

type Format = "csv" | "xlsx" | "pdf";

const options: PresetOption<Format>[] = [
  { value: "csv", label: "CSV", description: "Opens anywhere", tag: <span>Recommended</span> },
  { value: "xlsx", label: "Excel", description: "For spreadsheets" },
  {
    value: "pdf",
    label: "PDF",
    description: "Ignored here",
    disabledReason: "Available once you bid",
  },
];

function Controlled({ onChange = () => {} }: { onChange?: (value: Format) => void }) {
  const [value, setValue] = useState<Format>("csv");
  return (
    <>
      <PresetCards
        value={value}
        onValueChange={(next) => {
          setValue(next);
          onChange(next);
        }}
        options={options}
        label="Format"
      />
      <output data-testid="value">{value}</output>
    </>
  );
}

const group = () => screen.getByRole("radiogroup", { name: "Format" });

describe("PresetCards", () => {
  it("is a radio group named by its label, with one radio per option named by its title", () => {
    render(<Controlled />);
    expect(group()).toBeInTheDocument();
    expect(screen.getAllByRole("radio").map((r) => r.textContent?.slice(0, 3))).toEqual([
      "CSV",
      "Exc",
      "PDF",
    ]);
    expect(screen.getByRole("radio", { name: "CSV" })).toBeInTheDocument();
  });

  it("checks the chosen card only", () => {
    render(<Controlled />);
    expect(screen.getByRole("radio", { name: "CSV" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: "Excel" })).toHaveAttribute("aria-checked", "false");
  });

  it("describes each card with its description, and shows its tag", () => {
    render(<Controlled />);
    expect(screen.getByRole("radio", { name: "CSV" })).toHaveAccessibleDescription(
      "Opens anywhere",
    );
    expect(screen.getByText("Recommended")).toBeInTheDocument();
  });

  it("chooses a card on click", () => {
    const onChange = vi.fn();
    render(<Controlled onChange={onChange} />);
    fireEvent.click(screen.getByRole("radio", { name: "Excel" }));
    expect(onChange).toHaveBeenCalledWith("xlsx");
    expect(screen.getByTestId("value").textContent).toBe("xlsx");
    expect(screen.getByRole("radio", { name: "Excel" })).toHaveAttribute("aria-checked", "true");
  });

  it("moves the choice with the arrow keys, skipping a disabled card", async () => {
    const onChange = vi.fn();
    render(<Controlled onChange={onChange} />);
    const csv = screen.getByRole("radio", { name: "CSV" });
    csv.focus();
    fireEvent.keyDown(csv, { key: "ArrowRight" });
    await waitFor(() => expect(screen.getByRole("radio", { name: "Excel" })).toHaveFocus());
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith("xlsx"));
    // The next card is the disabled PDF one: the arrow passes over it, back to CSV.
    fireEvent.keyDown(screen.getByRole("radio", { name: "Excel" }), { key: "ArrowDown" });
    await waitFor(() => expect(screen.getByRole("radio", { name: "CSV" })).toHaveFocus());
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith("csv"));
  });

  it("disables a card with a reason that replaces its description", () => {
    const onChange = vi.fn();
    render(<Controlled onChange={onChange} />);
    const pdf = screen.getByRole("radio", { name: "PDF" });
    expect(pdf).toBeDisabled();
    expect(pdf).toHaveAccessibleDescription("Available once you bid");
    expect(screen.queryByText("Ignored here")).toBeNull();
    fireEvent.click(pdf);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("works with no description at all", () => {
    render(
      <PresetCards
        value="a"
        onValueChange={() => {}}
        label="Pick"
        options={[{ value: "a", label: "A" }]}
      />,
    );
    const radio = screen.getByRole("radio", { name: "A" });
    expect(radio).not.toHaveAttribute("aria-describedby");
  });

  it("lays out three columns by default, and fewer when asked", () => {
    const { rerender } = render(
      <PresetCards value="csv" onValueChange={() => {}} options={options} label="Format" />,
    );
    expect(group()).toHaveClass("@xl:grid-cols-3");
    rerender(
      <PresetCards
        value="csv"
        onValueChange={() => {}}
        options={options}
        label="Format"
        columns={1}
      />,
    );
    expect(group()).toHaveClass("grid-cols-1");
    expect(group()).not.toHaveClass("@xl:grid-cols-3");
  });

  it("drops the minimum card height when compact", () => {
    const { rerender } = render(
      <PresetCards value="csv" onValueChange={() => {}} options={options} label="Format" />,
    );
    expect(screen.getByRole("radio", { name: "CSV" })).not.toHaveClass("min-h-0");
    rerender(
      <PresetCards value="csv" onValueChange={() => {}} options={options} label="Format" compact />,
    );
    expect(screen.getByRole("radio", { name: "CSV" })).toHaveClass("min-h-0");
  });

  it("hands the chosen card to checkedRef, so a dialog can focus it", () => {
    const ref = createRef<HTMLButtonElement>();
    render(
      <PresetCards
        value="xlsx"
        onValueChange={() => {}}
        options={options}
        label="Format"
        checkedRef={ref}
      />,
    );
    expect(ref.current).toBe(screen.getByRole("radio", { name: "Excel" }));
  });

  it("merges a className on the wrapper after the container class", () => {
    const { container } = render(
      <PresetCards
        value="csv"
        onValueChange={() => {}}
        options={options}
        label="Format"
        className="mt-4"
      />,
    );
    expect(container.firstElementChild).toHaveClass("@container", "mt-4");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<Controlled />);
    expect(await axeViolations(container)).toEqual([]);
  });
});
