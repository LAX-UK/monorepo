import { renderHook } from "@testing-library/react";
import type { UseFormReturn } from "react-hook-form";
import { describe, expect, it } from "vitest";
import { useFormErrorSummary } from "./use-form-error-summary";

type Values = { name: string; email: string };

function formWith(errors: Record<string, { message: string }>): UseFormReturn<Values> {
  return {
    formState: { errors, isSubmitted: true, submitCount: 1 },
  } as unknown as UseFormReturn<Values>;
}

describe("useFormErrorSummary", () => {
  it("lists the errors of a form with two fields, in page order", () => {
    const form = formWith({ email: { message: "Enter your email" }, name: { message: "Enter" } });
    const { result } = renderHook(() =>
      useFormErrorSummary(form, { name: "name-id", email: "email-id" }),
    );
    expect(result.current.errors.map((error) => error.fieldId)).toEqual(["name-id", "email-id"]);
    expect(result.current.focusKey).toBe(1);
  });

  it("lists nothing for a one-field form: its message stays under the field", () => {
    const form = formWith({ email: { message: "Enter your email" } });
    const { result } = renderHook(() => useFormErrorSummary(form, { email: "email-id" }));
    expect(result.current.errors).toEqual([]);
  });
});
