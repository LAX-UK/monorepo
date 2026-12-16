import { RHFCheckboxField } from "@/components/auth/primitives/checkbox-field";
import { fireEvent, render, screen } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { describe, expect, it } from "vitest";

function Harness({ error }: { error?: string }) {
  const form = useForm<{ acceptTerms: boolean }>({ defaultValues: { acceptTerms: false } });
  if (error) form.setError("acceptTerms", { type: "required", message: error });
  return (
    <RHFCheckboxField control={form.control} name="acceptTerms" id="terms">
      I agree to the terms
    </RHFCheckboxField>
  );
}

describe("RHFCheckboxField", () => {
  it("ticks from its label and keeps the id the error summary links to", () => {
    render(<Harness />);
    const box = screen.getByRole("checkbox", { name: "I agree to the terms" });
    expect(box).toHaveAttribute("id", "terms");
    expect(box).not.toBeChecked();
    fireEvent.click(screen.getByText("I agree to the terms"));
    expect(box).toBeChecked();
  });

  it("names its inline error", () => {
    render(<Harness error="Accept the terms to continue." />);
    const box = screen.getByRole("checkbox", { name: "I agree to the terms" });
    expect(box).toHaveAttribute("aria-invalid", "true");
    expect(box).toHaveAccessibleDescription("Accept the terms to continue.");
  });
});
