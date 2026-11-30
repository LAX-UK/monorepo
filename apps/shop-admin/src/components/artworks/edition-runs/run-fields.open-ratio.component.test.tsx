// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type * as React from "react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

// Radix radios run focus and layout loops jsdom cannot settle; this keeps their choose contract.
vi.mock("@auction/ui/components/radio-group", async () => {
  const { createContext, useContext } = await import("react");
  const Group = createContext<{
    value?: string | undefined;
    onValueChange?: ((value: string) => void) | undefined;
  }>({});
  return {
    RadioGroup: ({
      children,
      value,
      onValueChange,
    }: {
      children: React.ReactNode;
      value?: string;
      onValueChange?: (value: string) => void;
    }) => <Group.Provider value={{ value, onValueChange }}>{children}</Group.Provider>,
    RadioGroupItem: function Item({
      id,
      value,
      disabled,
    }: {
      id?: string;
      value: string;
      disabled?: boolean;
    }) {
      const group = useContext(Group);
      return (
        <input
          type="radio"
          id={id}
          disabled={disabled}
          checked={group.value === value}
          onChange={() => group.onValueChange?.(value)}
        />
      );
    },
  };
});

const { RunFields } = await import("./run-fields.client");
const { emptyRunForm, runFormValues, validateRunForm, withTemplate } = await import(
  "@/lib/edition-run-form"
);

type Values = ReturnType<typeof emptyRunForm>;

function Harness({
  initial,
  linkedToOriginal,
  collectorKnown = false,
  editing = false,
  showErrors = false,
}: {
  initial: Values;
  linkedToOriginal: boolean;
  collectorKnown?: boolean;
  editing?: boolean;
  showErrors?: boolean;
}) {
  const [values, setValues] = useState(initial);
  const errors = showErrors ? validateRunForm(values, { linkedToOriginal, collectorKnown }) : {};
  return (
    <RunFields
      values={values}
      errors={errors}
      linkedToOriginal={linkedToOriginal}
      collectorKnown={collectorKnown}
      editing={editing}
      onChange={(patch) => setValues((current) => ({ ...current, ...patch }))}
    />
  );
}

const ratioInput = (owner: RegExp) => screen.getByRole("textbox", { name: owner });

afterEach(cleanup);

describe("open edition: who holds new prints", () => {
  it("uses the same rows as a limited run, starting at 10 / 10 / 4", () => {
    render(<Harness initial={withTemplate(emptyRunForm(), "open")} linkedToOriginal={false} />);
    expect(screen.getByRole("group", { name: /Who holds new prints/ })).toBeInTheDocument();
    expect(ratioInput(/^Buyer of the original/)).toHaveValue("10");
    expect(ratioInput(/^Artist$/)).toHaveValue("10");
    expect(ratioInput(/^LAX$/)).toHaveValue("4");
    expect(screen.getByText("Per 24 prints")).toBeInTheDocument();
    expect(screen.getByText("No linked original: LAX holds these prints")).toBeInTheDocument();
  });

  it("says the buyer's part is held until the original sells, then that it is theirs", () => {
    const values = { ...withTemplate(emptyRunForm(), "open"), firstBatchText: "20" };
    const { unmount } = render(<Harness initial={values} linkedToOriginal />);
    expect(screen.getByText("Held by LAX until the original sells")).toBeInTheDocument();
    expect(
      screen.getByText(
        "20 prints: 9 buyer of the original (held by LAX until the original sells), 8 artist, 3 LAX. Stock references OE-0001 to OE-0020.",
      ),
    ).toBeInTheDocument();
    unmount();
    render(<Harness initial={values} linkedToOriginal collectorKnown />);
    expect(screen.queryByText("Held by LAX until the original sells")).toBeNull();
    expect(
      screen.getByText(
        "20 prints: 9 buyer of the original, 8 artist, 3 LAX. Stock references OE-0001 to OE-0020.",
      ),
    ).toBeInTheDocument();
  });

  it("shows the ratio's error beside the rows and keeps the total live", () => {
    render(<Harness initial={withTemplate(emptyRunForm(), "open")} linkedToOriginal showErrors />);
    for (const owner of [/^Buyer of the original/, /^Artist$/, /^LAX$/]) {
      fireEvent.change(ratioInput(owner), { target: { value: "0" } });
    }
    expect(screen.getByText("The ratio needs at least 1 print in total")).toBeInTheDocument();
    expect(screen.getByText("Per 0 prints")).toBeInTheDocument();
    expect(ratioInput(/^Artist$/)).toHaveAttribute("aria-invalid", "true");
  });

  it("calls out a stored run with no collector share, as runs from before it read", () => {
    const migrated = runFormValues(
      { type: "open", ratio: { buyer: 0, artist: 50, lax: 50 } },
      { ap: 0, pp: 0, hc: 0, bat: 0 },
    );
    render(<Harness initial={migrated} linkedToOriginal editing />);
    expect(ratioInput(/^Buyer of the original/)).toHaveValue("0");
    expect(ratioInput(/^Artist$/)).toHaveValue("50");
    expect(ratioInput(/^LAX$/)).toHaveValue("50");
    expect(
      screen.getByText("The buyer of the original gets no prints from new batches"),
    ).toBeInTheDocument();
    // Nothing is held for a part of 0, so the row says nothing about holding.
    expect(screen.queryByText("Held by LAX until the original sells")).toBeNull();
    fireEvent.change(ratioInput(/^Buyer of the original/), { target: { value: "10" } });
    expect(
      screen.queryByText("The buyer of the original gets no prints from new batches"),
    ).toBeNull();
    expect(screen.getByText("Held by LAX until the original sells")).toBeInTheDocument();
  });
});
