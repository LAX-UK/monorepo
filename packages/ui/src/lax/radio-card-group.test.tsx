import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { axeViolations } from "../test/axe.js";
import { RadioCardGroup, type RadioCardOption } from "./radio-card-group.js";

const options: RadioCardOption[] = [
  { value: "individual", label: "Individual", description: "Bid in your own name" },
  { value: "company", label: "Company", description: "Bid for a business", meta: "£0" },
  { value: "trust", label: "Trust", disabled: true },
];

function Controlled(props: Partial<React.ComponentProps<typeof RadioCardGroup>>) {
  const [value, setValue] = useState("individual");
  return (
    <>
      <RadioCardGroup
        legend="Who is this account for?"
        value={value}
        onValueChange={setValue}
        options={options}
        {...props}
      />
      <output data-testid="value">{value}</output>
    </>
  );
}

describe("RadioCardGroup", () => {
  it("is a named radio group of radios named by their labels", () => {
    render(<Controlled />);
    const group = screen.getByRole("radiogroup", { name: "Who is this account for?" });
    expect(group).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Who is this account for?" }).tagName).toBe(
      "FIELDSET",
    );
    expect(screen.getAllByRole("radio").map((r) => r.getAttribute("aria-checked"))).toEqual([
      "true",
      "false",
      "false",
    ]);
    expect(screen.getByRole("radio", { name: "Company" })).toBeInTheDocument();
  });

  it("reads the description with the radio and shows the meta on the first line", () => {
    render(<Controlled />);
    const company = screen.getByRole("radio", { name: "Company" });
    expect(company).toHaveAccessibleDescription("Bid for a business");
    expect(screen.getByText("£0")).toHaveClass("radio-card__meta");
    expect(screen.getByText("Bid for a business")).toHaveClass("radio-card__description");
    expect(screen.getByText("Company")).toHaveClass("radio-card__label");
  });

  it("chooses on a click on the card's label", () => {
    render(<Controlled />);
    fireEvent.click(screen.getByText("Company"));
    expect(screen.getByTestId("value").textContent).toBe("company");
    expect(screen.getByRole("radio", { name: "Company" })).toBeChecked();
  });

  it("moves the choice with the arrow keys and skips a disabled card", async () => {
    render(<Controlled />);
    const individual = screen.getByRole("radio", { name: "Individual" });
    individual.focus();
    fireEvent.keyDown(individual, { key: "ArrowDown" });
    await waitFor(() => expect(screen.getByRole("radio", { name: "Company" })).toHaveFocus());
    expect(screen.getByRole("radio", { name: "Trust" })).toBeDisabled();
    fireEvent.click(screen.getByText("Trust"));
    expect(screen.getByTestId("value").textContent).not.toBe("trust");
  });

  it("marks the chosen card with the ink edge, the same as PresetCards", () => {
    render(<Controlled />);
    const card = screen
      .getByRole("radio", { name: "Individual" })
      .closest("[data-slot=radio-card]");
    expect(card?.className).toContain("has-[[data-state=checked]]:border-lax-ink");
    expect(card?.className).toContain("rounded-lax-card");
    expect(card?.className).toContain("bg-lax-surface");
  });

  it("shows an error under the cards, describes the group with it and marks it invalid", () => {
    render(<Controlled error="Choose an account type" />);
    const group = screen.getByRole("radiogroup");
    const message = screen.getByText("Choose an account type");
    expect(group).toHaveAttribute("aria-invalid", "true");
    expect(group).toHaveAttribute("aria-describedby", message.closest("p")?.id);
    expect(group).toHaveAccessibleDescription("Choose an account type");
  });

  it("can hide the legend visually and keep it for assistive technology", () => {
    render(<Controlled hideLegend />);
    expect(screen.getByText("Who is this account for?")).toHaveClass("sr-only");
    expect(
      screen.getByRole("radiogroup", { name: "Who is this account for?" }),
    ).toBeInTheDocument();
  });

  it("uses the id an option gives, and forwards a ref to the first radio", () => {
    const ref = createRef<HTMLButtonElement>();
    render(
      <Controlled
        inputRef={ref}
        options={[
          { value: "a", label: "A", id: "option-a" },
          { value: "b", label: "B" },
        ]}
      />,
    );
    expect(document.getElementById("option-a")).toBe(ref.current);
  });

  it("disables every card with `disabled`", () => {
    const onValueChange = vi.fn();
    render(
      <RadioCardGroup
        legend="Type"
        value="individual"
        onValueChange={onValueChange}
        options={options}
        disabled
      />,
    );
    for (const radio of screen.getAllByRole("radio")) expect(radio).toBeDisabled();
  });

  it("keeps a long label and description inside the card", () => {
    render(
      <Controlled
        options={[
          {
            value: "a",
            label: "A very long label that has to wrap rather than push the price out of the card",
            description: "Averyveryveryverylongunbrokenwordthatwouldotherwiseoverflowthecardedge",
            meta: "£1,234,567",
          },
        ]}
      />,
    );
    expect(screen.getByRole("radio")).toBeInTheDocument();
    expect(screen.getByText("£1,234,567").className).toContain("shrink-0");
    expect(
      screen.getByRole("radiogroup").querySelector("[data-slot=radio-card]")?.className,
    ).toContain("min-w-0");
  });

  it("has no axe violations, with or without an error", async () => {
    const plain = render(<Controlled />);
    expect(await axeViolations(plain.container)).toEqual([]);
    plain.unmount();
    const errored = render(<Controlled error="Choose one" />);
    expect(await axeViolations(errored.container)).toEqual([]);
  });
});
