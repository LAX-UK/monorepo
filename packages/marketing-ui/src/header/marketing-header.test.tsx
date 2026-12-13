import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MarketingHeader } from "./marketing-header.js";

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
});

function setup(overHero = false) {
  return render(
    <MarketingHeader
      testId="x-header"
      className="x-header"
      overHero={overHero}
      containerClassName="col"
      rowClassName="row"
      topBar={() => <div data-testid="top">top</div>}
      drawer={({ menuOpen }) => <div data-testid="drawer">{menuOpen ? "open" : "closed"}</div>}
      after={() => <div data-testid="after">after</div>}
    >
      {({ headerTone, menuOpen, setMenuOpen }) => (
        <button
          type="button"
          data-testid="menu"
          data-tone={headerTone}
          onClick={() => setMenuOpen(!menuOpen)}
        >
          menu
        </button>
      )}
    </MarketingHeader>,
  );
}

describe("MarketingHeader", () => {
  it("renders top bar, row, drawer in order inside the header, and after it", () => {
    setup();
    const header = screen.getByTestId("x-header");
    expect(header.tagName).toBe("HEADER");
    expect(header.className).toContain("x-header");
    const column = header.firstElementChild as HTMLElement;
    expect(column.className).toBe("col");
    expect(
      Array.from(column.children).map((c) => c.className || c.getAttribute("data-testid")),
    ).toEqual(["top", "row", "drawer"]);
    expect(header.nextElementSibling?.getAttribute("data-testid")).toBe("after");
  });

  it("is solid by default", () => {
    setup();
    const header = screen.getByTestId("x-header");
    expect(header.dataset.chromeVariant).toBe("solid");
    expect(header.dataset.headerTone).toBe("on-light");
    expect(header.dataset.atTop).toBe("true");
  });

  it("is transparent over a hero until the page scrolls", () => {
    setup(true);
    const header = screen.getByTestId("x-header");
    expect(header.dataset.chromeVariant).toBe("transparentUntilScroll");
    expect(header.dataset.headerTone).toBe("on-dark");
    act(() => {
      Object.defineProperty(window, "scrollY", { value: 200, configurable: true });
      window.dispatchEvent(new Event("scroll"));
    });
    expect(header.dataset.atTop).toBe("false");
    expect(header.dataset.headerTone).toBe("on-light");
    Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
  });

  it("goes solid while the menu is open and shares state with slots", () => {
    setup(true);
    const header = screen.getByTestId("x-header");
    fireEvent.click(screen.getByTestId("menu"));
    expect(screen.getByTestId("drawer").textContent).toBe("open");
    expect(header.dataset.headerTone).toBe("on-light");
  });
});
