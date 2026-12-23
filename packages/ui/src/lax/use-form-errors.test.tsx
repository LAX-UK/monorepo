import { act, render, renderHook, screen } from "@testing-library/react";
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

  describe("one field that can error (singleFieldId)", () => {
    function OneField({ fieldCount = 1 }: { fieldCount?: number }) {
      const { summaryOf, failedSubmits, fail, announce } = useFormErrors({
        fieldCount,
        singleFieldId: "name",
      });
      return (
        <form>
          <ErrorSummary errors={summaryOf(ERRORS)} focusKey={failedSubmits} />
          <button type="button" onClick={fail}>
            Send
          </button>
          <input id="name" aria-label="Name" />
          <span data-testid="announce">{String(announce)}</span>
        </form>
      );
    }

    it("counts failed submits and shows no summary", () => {
      const { result } = renderHook(() => useFormErrors({ fieldCount: 1, singleFieldId: "name" }));
      expect(result.current.failedSubmits).toBe(0);
      act(() => result.current.fail());
      act(() => result.current.fail());
      expect(result.current.failedSubmits).toBe(2);
      expect(result.current.summaryOf(ERRORS.slice(0, 1))).toEqual([]);
    });

    it("moves focus to the field after a failed submit, and does not announce", () => {
      render(<OneField />);
      screen.getByRole("button", { name: "Send" }).focus();
      act(() => screen.getByRole("button", { name: "Send" }).click());
      expect(screen.getByRole("textbox", { name: "Name" })).toHaveFocus();
      expect(screen.getByTestId("announce")).toHaveTextContent("false");
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("announces when the field already had focus at the failed submit", () => {
      render(<OneField />);
      const input = screen.getByRole("textbox", { name: "Name" });
      input.focus();
      act(() => screen.getByRole("button", { name: "Send" }).click());
      expect(input).toHaveFocus();
      expect(screen.getByTestId("announce")).toHaveTextContent("true");
    });

    it("does not pull focus before the first failed submit", () => {
      render(<OneField />);
      expect(screen.getByRole("textbox", { name: "Name" })).not.toHaveFocus();
    });

    it("does not pull focus again when only the field count changes", () => {
      const { rerender } = render(<OneField />);
      act(() => screen.getByRole("button", { name: "Send" }).click());
      screen.getByRole("button", { name: "Send" }).focus();
      rerender(<OneField fieldCount={1} />);
      expect(screen.getByRole("button", { name: "Send" })).toHaveFocus();
    });

    it("leaves a form with two or more fields to its summary", () => {
      render(<OneField fieldCount={2} />);
      act(() => screen.getByRole("button", { name: "Send" }).click());
      expect(screen.getByRole("alert", { name: "There is a problem" })).toHaveFocus();
      expect(screen.getByRole("textbox", { name: "Name" })).not.toHaveFocus();
      expect(screen.getByTestId("announce")).toHaveTextContent("false");
    });

    it("does nothing extra without singleFieldId", () => {
      function Plain() {
        const { fail, announce } = useFormErrors({ fieldCount: 1 });
        return (
          <>
            <button type="button" onClick={fail}>
              Send
            </button>
            <input id="name" aria-label="Name" />
            <span data-testid="announce">{String(announce)}</span>
          </>
        );
      }
      render(<Plain />);
      act(() => screen.getByRole("button", { name: "Send" }).click());
      expect(screen.getByRole("textbox", { name: "Name" })).not.toHaveFocus();
    });
  });
});
