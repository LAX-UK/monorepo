import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { NavScrollArea, navFadeMask, scrollEdges } from "./nav-scroll-area.js";

describe("scrollEdges", () => {
  it("shows nothing when everything fits", () => {
    expect(scrollEdges({ scrollTop: 0, scrollHeight: 400, clientHeight: 400 })).toEqual({
      top: false,
      bottom: false,
    });
  });

  it("marks the bottom while more pages wait below", () => {
    expect(scrollEdges({ scrollTop: 0, scrollHeight: 900, clientHeight: 400 })).toEqual({
      top: false,
      bottom: true,
    });
  });

  it("marks both edges mid-scroll and only the top at the end", () => {
    expect(scrollEdges({ scrollTop: 200, scrollHeight: 900, clientHeight: 400 })).toEqual({
      top: true,
      bottom: true,
    });
    expect(scrollEdges({ scrollTop: 500, scrollHeight: 900, clientHeight: 400 })).toEqual({
      top: true,
      bottom: false,
    });
  });
});

describe("navFadeMask", () => {
  it("draws no mask while everything fits", () => {
    expect(navFadeMask({ top: false, bottom: false })).toBeUndefined();
  });

  it("makes the outer 0.75rem of a faded edge fully transparent, so a barely clipped row is not drawn", () => {
    expect(navFadeMask({ top: false, bottom: true })).toContain("transparent_calc(100%-0.75rem)");
    expect(navFadeMask({ top: true, bottom: false })).toContain("transparent_0.75rem");
    const both = navFadeMask({ top: true, bottom: true });
    expect(both).toContain("transparent_0.75rem");
    expect(both).toContain("transparent_calc(100%-0.75rem)");
  });
});

describe("NavScrollArea", () => {
  it("renders its children in a scroll box with no fade while it fits", () => {
    const { container, getByText } = render(
      <NavScrollArea>
        <a href="/x">Orders</a>
      </NavScrollArea>,
    );
    expect(getByText("Orders")).toBeInTheDocument();
    // Nothing is painted over the nav: the fade is a mask on the scroll box.
    expect(container.querySelectorAll("[aria-hidden]")).toHaveLength(0);
    expect(container.querySelector("[data-fade]")).toBeNull();
  });
});
