import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import {
  LiveConnectivityNoticeProvider,
  useLiveConnectivityNoticeReporter,
  useLiveConnectivityNoticeReporterOptional,
  useLiveConnectivityNotices,
} from "./live-connectivity-notice";

function wrapper({ children }: { children: ReactNode }) {
  return <LiveConnectivityNoticeProvider>{children}</LiveConnectivityNoticeProvider>;
}

describe("live connectivity notice reporter", () => {
  it("is the same object on every render, so effects that depend on it do not restart", () => {
    const { result, rerender } = renderHook(() => useLiveConnectivityNoticeReporterOptional(), {
      wrapper,
    });
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);

    const required = renderHook(() => useLiveConnectivityNoticeReporter(), { wrapper });
    const requiredFirst = required.result.current;
    required.rerender();
    expect(required.result.current).toBe(requiredFirst);
  });

  it("is null outside the provider", () => {
    const { result } = renderHook(() => useLiveConnectivityNoticeReporterOptional());
    expect(result.current).toBeNull();
  });

  it("clearing a notice that is not there leaves the list, and its readers, alone", () => {
    let renders = 0;
    const { result } = renderHook(
      () => {
        renders += 1;
        return {
          reporter: useLiveConnectivityNoticeReporter(),
          notices: useLiveConnectivityNotices(),
        };
      },
      { wrapper },
    );
    act(() => result.current.reporter.reportNotice({ id: "a", message: "A" }));
    const list = result.current.notices;
    const before = renders;
    act(() => result.current.reporter.clearNotice("missing"));
    expect(result.current.notices).toBe(list);
    expect(renders).toBe(before);
    act(() => result.current.reporter.clearNotice("a"));
    expect(result.current.notices).toEqual([]);
  });
});
