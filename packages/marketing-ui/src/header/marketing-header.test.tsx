import { Tooltip, TooltipContent, TooltipTrigger } from "@auction/ui/lax/tooltip-primitives";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

afterEach(() => {
  Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
});

function setup(overHero = false, resetKey?: string) {
  return render(
    <MarketingHeader
      {...(resetKey !== undefined ? { resetKey } : {})}
      testId="x-header"
      className="x-header"
      overHero={overHero}
      containerClassName="col"
      rowClassName="row"
      topBar={() => <div data-testid="top">top</div>}
      drawer={({ menuOpen }) => <div data-testid="drawer">{menuOpen ? "open" : "closed"}</div>}
      after={() => <div data-testid="after">after</div>}
    >
      {({ headerTone, setMenuOpen, setMegaOpen, setSearchOpen }) => (
        <>
          <button
            type="button"
            data-testid="menu"
            data-tone={headerTone}
            onClick={() => setMenuOpen((open) => !open)}
          >
            menu
          </button>
          <button type="button" data-testid="mega" onClick={() => setMegaOpen(true)}>
            mega
          </button>
          <button type="button" data-testid="search" onClick={() => setSearchOpen(true)}>
            search
          </button>
        </>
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
  });

  it("goes solid while the menu is open and shares state with slots", () => {
    setup(true);
    const header = screen.getByTestId("x-header");
    fireEvent.click(screen.getByTestId("menu"));
    expect(screen.getByTestId("drawer").textContent).toBe("open");
    expect(header.dataset.headerTone).toBe("on-light");
  });

  it("open search forces solid", () => {
    setup(true);
    const header = screen.getByTestId("x-header");
    expect(header.dataset.headerTone).toBe("on-dark");
    fireEvent.click(screen.getByTestId("search"));
    expect(header.dataset.headerTone).toBe("on-light");
    expect(header.className).toContain("bg-surface");
  });

  it("megaOpen applies the mega class", () => {
    setup();
    const header = screen.getByTestId("x-header");
    expect(header.className).not.toContain("shadow-none");
    fireEvent.click(screen.getByTestId("mega"));
    expect(header.className).toContain("shadow-none");
  });

  it("menu closes when resetKey changes", () => {
    const view = setup(false, "/a");
    fireEvent.click(screen.getByTestId("menu"));
    expect(screen.getByTestId("drawer").textContent).toBe("open");
    view.rerender(
      <MarketingHeader
        resetKey="/b"
        testId="x-header"
        className="x-header"
        containerClassName="col"
        rowClassName="row"
        topBar={() => <div data-testid="top">top</div>}
        drawer={({ menuOpen }) => <div data-testid="drawer">{menuOpen ? "open" : "closed"}</div>}
      >
        {() => <div />}
      </MarketingHeader>,
    );
    expect(screen.getByTestId("drawer").textContent).toBe("closed");
  });

  describe("belowContainer and dataAttributes", () => {
    it("renders below rows inside the header after the column, and puts data attributes on it", () => {
      render(
        <MarketingHeader
          testId="x-header"
          containerClassName="col"
          rowClassName="row"
          dataAttributes={{ "data-marker": "" }}
          topBar={() => <div />}
          drawer={() => <div />}
          belowContainer={({ menuOpen }) => <div data-testid="below">{String(menuOpen)}</div>}
        >
          {() => <div />}
        </MarketingHeader>,
      );
      const header = screen.getByTestId("x-header");
      expect(header).toHaveAttribute("data-marker", "");
      expect(header.lastElementChild).toBe(screen.getByTestId("below"));
      expect(header.firstElementChild?.className).toBe("col");
    });
  });

  describe("tooltipProvider", () => {
    function withTooltip(tooltipProvider?: boolean) {
      return render(
        <MarketingHeader
          testId="x-header"
          containerClassName="col"
          rowClassName="row"
          topBar={() => null}
          drawer={() => null}
          {...(tooltipProvider ? { tooltipProvider } : {})}
        >
          {() => (
            <Tooltip>
              <TooltipTrigger>tip</TooltipTrigger>
              <TooltipContent>hint</TooltipContent>
            </Tooltip>
          )}
        </MarketingHeader>,
      );
    }

    it("lets a slot use tooltips when asked", () => {
      withTooltip(true);
      expect(screen.getByText("tip")).toBeTruthy();
    });

    it("does not provide tooltips by default", () => {
      const spy = vi.spyOn(console, "error").mockImplementation(() => {});
      expect(() => withTooltip()).toThrow(/Tooltip/);
      spy.mockRestore();
    });
  });
});
