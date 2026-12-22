import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readScrollEdges, useScrollEdges } from "./use-scroll-edges.js";

function Probe() {
  const ref = { current: null as HTMLDivElement | null };
  const setRef = (el: HTMLDivElement | null) => {
    ref.current = el;
  };
  return <ProbeInner setRef={setRef} refObj={ref} />;
}

import { useRef } from "react";
function ProbeInner({ setRef }: { setRef: (el: HTMLDivElement | null) => void; refObj: unknown }) {
  const r = useRef<HTMLDivElement | null>(null);
  const edges = useScrollEdges(r);
  return (
    <div
      data-testid="row"
      data-end={String(edges.end)}
      ref={(el) => {
        r.current = el;
        setRef(el);
      }}
    >
      <span>x</span>
    </div>
  );
}

describe("readScrollEdges", () => {
  it("ignores empty padding at either end", () => {
    expect(
      readScrollEdges({
        scrollLeft: 4,
        clientWidth: 100,
        scrollWidth: 208,
        padStart: 4,
        padEnd: 4,
      }),
    ).toEqual({ start: false, end: true });
  });
});

describe("useScrollEdges", () => {
  afterEach(() => vi.restoreAllMocks());

  it("reads computed padding on mount, not on every scroll", () => {
    const spy = vi.spyOn(window, "getComputedStyle");
    const { getByTestId } = render(<Probe />);
    const row = getByTestId("row");
    const afterMount = spy.mock.calls.length;
    expect(afterMount).toBeGreaterThan(0);
    act(() => {
      row.dispatchEvent(new Event("scroll"));
      row.dispatchEvent(new Event("scroll"));
    });
    expect(spy.mock.calls.length).toBe(afterMount);
  });
});
