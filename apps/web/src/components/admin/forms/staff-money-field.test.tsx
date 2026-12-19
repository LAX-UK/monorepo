import {
  EMPTY_ACCEPT_PROPOSAL,
  EMPTY_TERMS,
  acceptProposalFormSchema,
  termsFormSchema,
} from "@/lib/admin/submissions/accept-proposal-form";
import { STAFF_PARSE_PARAMS } from "@/lib/forms/staff-error-map";
import { zodResolver } from "@hookform/resolvers/zod";
import { fireEvent, render, screen } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { describe, expect, it, vi } from "vitest";
import { StaffMoneyField } from "./staff-form-fields";

const UNREADABLE = "Enter an amount in pounds";

function OptionalReserve({ onValid }: { onValid: (value: string) => void }) {
  const form = useForm({
    resolver: zodResolver(acceptProposalFormSchema, STAFF_PARSE_PARAMS),
    defaultValues: EMPTY_ACCEPT_PROPOSAL,
  });
  return (
    <form onSubmit={form.handleSubmit((values) => onValid(values.reservePrice))}>
      <StaffMoneyField
        control={form.control}
        formId="f"
        name="reservePrice"
        label="Reserve"
        optional
      />
      <button type="submit">Save</button>
    </form>
  );
}

function RequiredLow({ onValid }: { onValid: (value: string) => void }) {
  const form = useForm({
    resolver: zodResolver(termsFormSchema, STAFF_PARSE_PARAMS),
    defaultValues: { ...EMPTY_TERMS, estimateHigh: "9000.00", commissionRate: "0.15" },
  });
  return (
    <form onSubmit={form.handleSubmit((values) => onValid(values.estimateLow))}>
      <StaffMoneyField control={form.control} formId="f" name="estimateLow" label="Low estimate" />
      <button type="submit">Save</button>
    </form>
  );
}

function typeAndSave(text: string) {
  fireEvent.change(screen.getByRole("textbox"), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
}

const unreadable = ["5k", "1,00", "1e3"];

describe("StaffMoneyField on an optional amount", () => {
  it.each(unreadable)("refuses %s instead of saving it as none", async (text) => {
    const onValid = vi.fn();
    render(<OptionalReserve onValid={onValid} />);
    typeAndSave(text);
    expect(await screen.findByText(UNREADABLE)).toBeInTheDocument();
    expect(onValid).not.toHaveBeenCalled();
  });

  it.each(["", "   "])("saves %j as none", async (text) => {
    const onValid = vi.fn();
    render(<OptionalReserve onValid={onValid} />);
    typeAndSave(text);
    await vi.waitFor(() => expect(onValid).toHaveBeenCalledWith(""));
    expect(screen.queryByText(UNREADABLE)).toBeNull();
  });

  it("saves £1,000.50 as 1000.50", async () => {
    const onValid = vi.fn();
    render(<OptionalReserve onValid={onValid} />);
    typeAndSave("£1,000.50");
    await vi.waitFor(() => expect(onValid).toHaveBeenCalledWith("1000.50"));
  });
});

describe("StaffMoneyField on a required amount", () => {
  it.each(unreadable)("refuses %s with the amount message", async (text) => {
    const onValid = vi.fn();
    render(<RequiredLow onValid={onValid} />);
    typeAndSave(text);
    expect(await screen.findByText(UNREADABLE)).toBeInTheDocument();
    expect(onValid).not.toHaveBeenCalled();
  });

  it.each(["", "   "])("keeps the required message for %j", async (text) => {
    const onValid = vi.fn();
    render(<RequiredLow onValid={onValid} />);
    typeAndSave(text);
    expect(await screen.findByText("Enter the low estimate")).toBeInTheDocument();
    expect(screen.queryByText(UNREADABLE)).toBeNull();
    expect(onValid).not.toHaveBeenCalled();
  });

  it("saves £1,000.50 as 1000.50", async () => {
    const onValid = vi.fn();
    render(<RequiredLow onValid={onValid} />);
    typeAndSave("£1,000.50");
    await vi.waitFor(() => expect(onValid).toHaveBeenCalledWith("1000.50"));
  });
});
