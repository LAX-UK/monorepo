import { render, renderHook, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ErrorSummary, SUMMARY_MIN_FIELDS, formShowsSummary, useFormErrors } from "./index.js";

const ERRORS = [
  { fieldId: "name", message: "Enter your name" },
  { fieldId: "email", message: "Enter your email address" },
];

describe("useFormErrors", () => {
  it("shows a summary from two fields up", () => {
    expect(SUMMARY_MIN_FIELDS).toBe(2);
    expect(formShowsSummary(1)).toBe(false);
    expect(formShowsSummary(2)).toBe(true);
    expect(formShowsSummary(5)).toBe(true);
  });

  it("hands a one-field form no summary: its message belongs under the field", () => {
    const { result } = renderHook(() => useFormErrors({ fieldCount: 1 }));
    expect(result.current.showSummary).toBe(false);
    expect(result.current.summaryOf(ERRORS.slice(0, 1))).toEqual([]);
  });

  it("hands a form with two or more fields its errors for the summary", () => {
    const { result } = renderHook(() => useFormErrors({ fieldCount: 2 }));
    expect(result.current.showSummary).toBe(true);
    expect(result.current.summaryOf(ERRORS)).toEqual(ERRORS);
  });

  it("keeps summaryOf stable while the rule does not change", () => {
    const { result, rerender } = renderHook(({ fieldCount }) => useFormErrors({ fieldCount }), {
      initialProps: { fieldCount: 3 },
    });
    const first = result.current.summaryOf;
    rerender({ fieldCount: 4 });
    expect(result.current.summaryOf).toBe(first);
  });

  it("renders no summary for one field and a focused one for two", () => {
    function Form({ fieldCount }: { fieldCount: number }) {
      const { summaryOf } = useFormErrors({ fieldCount });
      return <ErrorSummary errors={summaryOf(ERRORS)} focusKey={1} />;
    }
    const { rerender } = render(<Form fieldCount={1} />);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    rerender(<Form fieldCount={2} />);
    expect(screen.getByRole("alert", { name: "There is a problem" })).toHaveFocus();
  });
});
