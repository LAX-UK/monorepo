import { CurrencyInput } from "@/components/dashboard/submission-wizard/currency-input";
import { DetailsStep } from "@/components/dashboard/submission-wizard/steps/details-step";
import { PricingStep } from "@/components/dashboard/submission-wizard/steps/pricing-step";
import { ProvenanceStep } from "@/components/dashboard/submission-wizard/steps/provenance-step";
import { EMPTY_SUBMISSION_FORM_VALUES } from "@/lib/forms/submission/item-submission-form-defaults";
import type { ItemSubmissionFormValues } from "@auction/validators";
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { describe, expect, it } from "vitest";

function Harness({ step }: { step: "details" | "pricing" | "provenance" }) {
  const form = useForm<ItemSubmissionFormValues>({ defaultValues: EMPTY_SUBMISSION_FORM_VALUES });
  const props = { form, isSubmitting: false };
  return (
    <form>
      {step === "details" ? <DetailsStep {...props} /> : null}
      {step === "pricing" ? <PricingStep {...props} /> : null}
      {step === "provenance" ? <ProvenanceStep {...props} /> : null}
      <output data-testid="values">{JSON.stringify(form.watch())}</output>
    </form>
  );
}

function values() {
  return JSON.parse(screen.getByTestId("values").textContent ?? "{}") as ItemSubmissionFormValues;
}

describe("details step", () => {
  it("labels the fields and marks the optional ones", () => {
    render(<Harness step="details" />);
    expect(screen.getByLabelText(/^Medium/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Dimensions/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Signature note/)).toBeInTheDocument();
    expect(screen.getByLabelText("Description")).not.toHaveTextContent("Optional");
    expect(screen.getAllByText("Optional")).toHaveLength(3);
  });

  it("writes the signed checkbox and the description to the form", () => {
    render(<Harness step="details" />);
    fireEvent.click(screen.getByRole("checkbox", { name: "The work is signed" }));
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Oil on board" } });
    expect(values().isSigned).toBe(true);
    expect(values().description).toBe("Oil on board");
  });
});

describe("pricing step", () => {
  it("keeps the price ids the error summary links to", () => {
    render(<Harness step="pricing" />);
    expect(screen.getByLabelText(/^Asking price/)).toHaveAttribute(
      "id",
      "sell-field-askingPrice-form-item",
    );
    expect(screen.getByLabelText(/^Reserve/)).toHaveAttribute(
      "id",
      "sell-field-reservePrice-form-item",
    );
  });

  it("tidies a typed price and describes the asking price", () => {
    render(<Harness step="pricing" />);
    const asking = screen.getByLabelText(/^Asking price/);
    expect(asking).toHaveAccessibleDescription(/not shown to bidders/);
    fireEvent.change(asking, { target: { value: "1,200.5x" } });
    expect(values().askingPrice).toBe((asking as HTMLInputElement).value);
    expect(asking).toHaveAttribute("inputmode", "decimal");
  });
});

describe("provenance step", () => {
  it("adds an entry with labelled fields", () => {
    render(<Harness step="provenance" />);
    fireEvent.click(screen.getByRole("button", { name: "Add provenance entry" }));
    fireEvent.change(screen.getByLabelText(/^Period/), { target: { value: "2022" } });
    fireEvent.change(screen.getByLabelText("Note"), { target: { value: "Private collection" } });
    expect(values().provenance).toEqual([{ period: "2022", note: "Private collection" }]);
  });

  it("adds an exhibition with year, venue and note", () => {
    render(<Harness step="provenance" />);
    fireEvent.click(screen.getByRole("button", { name: "Add exhibition" }));
    fireEvent.change(screen.getByLabelText(/^Year/), { target: { value: "2023" } });
    fireEvent.change(screen.getByLabelText("Venue"), { target: { value: "Tate" } });
    expect(values().exhibitions).toEqual([{ year: "2023", venue: "Tate", note: "" }]);
  });
});

describe("CurrencyInput", () => {
  it("shows a leading £ and reports the tidied text", () => {
    function Controlled() {
      const [value, setValue] = useState("");
      return <CurrencyInput aria-label="Price" value={value} onChange={setValue} />;
    }
    render(<Controlled />);
    const input = screen.getByLabelText("Price");
    expect(input.parentElement?.textContent).toContain("£");
    fireEvent.change(input, { target: { value: "12ab" } });
    expect((input as HTMLInputElement).value).toBe("12");
  });
});
