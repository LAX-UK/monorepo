import { renderHook } from "@testing-library/react";
import { StrictMode } from "react";
import { describe, expect, it, vi } from "vitest";
import { useReportOnce } from "./use-report-once.js";

describe("useReportOnce", () => {
  it("reports an error once across re-renders with a new inline callback", () => {
    const report = vi.fn();
    const error = new Error("boom");
    const { rerender } = renderHook(({ r }) => useReportOnce(error, r), {
      initialProps: { r: (e: Error) => report(e) },
    });
    rerender({ r: (e: Error) => report(e) });
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith(error);
  });

  it("reports once under StrictMode's double effect", () => {
    const report = vi.fn();
    const error = new Error("pinned");
    renderHook(() => useReportOnce(error, report), { wrapper: StrictMode });
    expect(report).toHaveBeenCalledTimes(1);
  });

  it("reports a new error again, with the latest callback", () => {
    const first = vi.fn();
    const latest = vi.fn();
    const a = new Error("a");
    const b = new Error("b");
    const { rerender } = renderHook(({ e, r }) => useReportOnce(e, r), {
      initialProps: { e: a, r: first },
    });
    rerender({ e: b, r: latest });
    expect(first).toHaveBeenCalledWith(a);
    expect(latest).toHaveBeenCalledWith(b);
    expect(first).toHaveBeenCalledTimes(1);
  });

  it("does nothing without a callback", () => {
    expect(() => renderHook(() => useReportOnce(new Error("x"), undefined))).not.toThrow();
  });
});
