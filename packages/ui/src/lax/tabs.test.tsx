import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  Count,
  PlainLink as Link,
  SecondaryTabNav,
  SegmentedControl,
  TabNav,
  type TabNavItem,
} from "./index.js";
import { SegmentedLinks } from "./tabs.js";

const pages: TabNavItem[] = [
  { id: "registrations", label: "Registrations", href: "/sales/1/registrations", count: 12 },
  {
    id: "telephone-bookings",
    label: "Telephone bookings",
    href: "/sales/1/telephone-bookings",
    count: 2,
    countTone: "attention",
    countLabel: "waiting",
  },
];

describe("SecondaryTabNav", () => {
  it("renders each page as a link in a named navigation, marking only the current one", () => {
    render(
      <SecondaryTabNav items={pages} activeId="telephone-bookings" label="Bidders" Link={Link} />,
    );
    const nav = screen.getByRole("navigation", { name: "Bidders" });
    const links = Array.from(nav.querySelectorAll("a"));
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/sales/1/registrations",
      "/sales/1/telephone-bookings",
    ]);
    expect(screen.getByRole("link", { name: /Telephone bookings/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: /Registrations/ })).not.toHaveAttribute("aria-current");
  });

  it("mutes a zero count and leaves other counts alone", () => {
    render(
      <SecondaryTabNav
        items={[
          { id: "a", label: "Upcoming", href: "/a", count: 0 },
          { id: "b", label: "Live", href: "/b", count: 2 },
          { id: "c", label: "Waiting", href: "/c", count: 0, countTone: "attention" },
        ]}
        activeId="b"
        label="Sales"
        Link={Link}
      />,
    );
    expect(screen.getByText("0", { selector: "span.bg-lax-neutral-bg" })).toHaveClass(
      "text-lax-subtle",
    );
    expect(screen.getByText("2")).not.toHaveClass("text-lax-subtle");
    expect(screen.getByText("0", { selector: "span.bg-lax-ink" })).not.toHaveClass(
      "text-lax-subtle",
    );
  });

  it("shows each page's count, with work waiting in the attention tone and its meaning", () => {
    render(<SecondaryTabNav items={pages} activeId="registrations" label="Bidders" Link={Link} />);
    expect(screen.getByRole("link", { name: "Registrations 12" })).toBeInTheDocument();
    const waiting = screen.getByRole("link", { name: "Telephone bookings 2 waiting" });
    expect(waiting.querySelector(".bg-lax-ink")).not.toBeNull();
  });
});

describe("TabNav that scrolls", () => {
  it("keeps every tab in one row, never folding them into More", () => {
    render(
      <TabNav
        items={pages}
        activeId="registrations"
        label="Bidders"
        Link={Link}
        overflow="scroll"
      />,
    );
    const nav = screen.getByRole("navigation", { name: "Bidders" });
    expect(nav.querySelectorAll("a")).toHaveLength(2);
    expect(nav.className).toContain("overflow-x-auto");
    expect(nav).toHaveClass("-m-[4px]", "p-[4px]");
    expect(screen.queryByRole("button", { name: /More/ })).toBeNull();
  });
});

describe("Count", () => {
  it("reads its meaning after the number without showing it", () => {
    render(<Count value={3} tone="attention" label="waiting" />);
    const label = screen.getByText("waiting");
    expect(label).toHaveClass("sr-only");
    expect(label.parentElement).toHaveTextContent("3 waiting");
  });

  it("is drawn at 12px, the smallest text the workspace uses", () => {
    render(<Count value={3} label="waiting" />);
    expect(screen.getByText("waiting").parentElement).toHaveClass("text-lax-12");
  });
});

describe("TabNav for in-page links", () => {
  it("marks the section in view with aria-current=true and runs the item's click handler", () => {
    const onClick = vi.fn((event: { preventDefault: () => void }) => event.preventDefault());
    render(
      <TabNav
        label="Sale sections"
        Link={Link}
        activeId="lots"
        items={[
          { id: "about", label: "About", href: "#about", currentKind: "true" },
          { id: "lots", label: "Lots", href: "#lots", currentKind: "true", onClick },
        ]}
      />,
    );
    const lots = screen.getByRole("link", { name: "Lots" });
    expect(lots).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("link", { name: "About" })).not.toHaveAttribute("aria-current");
    fireEvent.click(lots);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe("SegmentedControl", () => {
  const options = [
    { value: "grid", label: "Grid" },
    { value: "list", label: "List" },
  ] as const;

  it("reports the chosen segment and ignores a click on the current one", () => {
    const onValueChange = vi.fn();
    render(
      <SegmentedControl
        label="View"
        value="grid"
        onValueChange={onValueChange}
        options={options}
      />,
    );
    fireEvent.click(screen.getByRole("radio", { name: "List" }));
    expect(onValueChange).toHaveBeenCalledWith("list");
    onValueChange.mockClear();
    fireEvent.click(screen.getByRole("radio", { name: "Grid" }));
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("can be disabled while a change is pending", () => {
    render(
      <SegmentedControl
        label="View"
        value="grid"
        onValueChange={() => {}}
        options={options}
        disabled
      />,
    );
    expect(screen.getByRole("radio", { name: "List" })).toBeDisabled();
  });
});

describe("SegmentedLinks", () => {
  const items = [
    { id: "all", label: "All", href: "/lots", count: 9 },
    { id: "live", label: "Live", href: "/lots?status=live", count: 2, countLabel: "lots" },
    { id: "ended", label: "Ended", href: "/lots?status=ended" },
  ];

  it("renders each choice as a link in a named navigation, marking only the current one", () => {
    render(<SegmentedLinks items={items} activeId="live" label="Lot status" Link="a" />);
    const nav = screen.getByRole("navigation", { name: "Lot status" });
    const links = Array.from(nav.querySelectorAll("a"));
    expect(links.map((link) => link.getAttribute("aria-current"))).toEqual([null, "page", null]);
    expect(screen.getByRole("link", { name: "Live 2 lots" })).toHaveAttribute(
      "href",
      "/lots?status=live",
    );
  });

  it("shows a count only for the segments that have one", () => {
    render(<SegmentedLinks items={items} activeId="all" label="Lot status" Link="a" />);
    expect(screen.getByRole("link", { name: "All 9" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ended" })).toHaveTextContent(/^Ended$/);
  });

  it("draws the segments like SegmentedControl, with a leading mark", () => {
    render(
      <SegmentedLinks
        items={[{ ...items[1]!, leading: <i data-testid="dot" /> }]}
        activeId="live"
        label="Lot status"
        Link="a"
      />,
    );
    const link = screen.getByRole("link");
    expect(link).toHaveClass("text-lax-ui", "rounded-lax-badge", "lax-focus");
    expect(link.firstElementChild).toBe(screen.getByTestId("dot"));
    expect(link.parentElement).toHaveClass("lax-target", "h-lax-control-md", "rounded-lax-control");
  });

  it("reports a selection", () => {
    const onSelect = vi.fn();
    render(
      <SegmentedLinks
        items={items}
        activeId="all"
        label="Lot status"
        Link="a"
        onSelect={onSelect}
      />,
    );
    const ended = screen.getByRole("link", { name: "Ended" });
    // jsdom cannot navigate; the click is only to be seen.
    ended.addEventListener("click", (event) => event.preventDefault());
    fireEvent.click(ended);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });
});

describe("TabNav that folds into More", () => {
  const sections: TabNavItem[] = [
    { id: "new", label: "New from Zoho", href: "/z", count: 3 },
    { id: "decisions", label: "Needs a decision", href: "/z?tab=decisions", count: 1 },
    { id: "all", label: "All artworks", href: "/z?tab=all" },
  ];
  const TAB_WIDTH = 140;
  const MORE_WIDTH = 80;

  /** jsdom has no layout, so the widths the kit measures are stood in for here. */
  function withLayout(navWidth: number, run: () => void) {
    const offset = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth");
    const client = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth");
    Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
      configurable: true,
      get(this: HTMLElement) {
        return this.textContent?.startsWith("More") ? MORE_WIDTH : TAB_WIDTH;
      },
    });
    Object.defineProperty(HTMLElement.prototype, "clientWidth", {
      configurable: true,
      get(this: HTMLElement) {
        return this.tagName === "NAV" ? navWidth : 0;
      },
    });
    // The nav keeps 4px of padding a side for the focus ring (Tailwind is not loaded in jsdom).
    const realComputedStyle = window.getComputedStyle.bind(window);
    const computed = vi.spyOn(window, "getComputedStyle").mockImplementation((element, pseudo) => {
      const style = realComputedStyle(element, pseudo);
      if (element.tagName !== "NAV") return style;
      return new Proxy(style, {
        get: (target, key) =>
          key === "paddingLeft" || key === "paddingRight"
            ? "4px"
            : Reflect.get(target, key, target),
      });
    });
    try {
      run();
    } finally {
      computed.mockRestore();
      if (offset) Object.defineProperty(HTMLElement.prototype, "offsetWidth", offset);
      if (client) Object.defineProperty(HTMLElement.prototype, "clientWidth", client);
    }
  }

  const tabLink = (name: RegExp) => screen.getByRole("link", { name });

  it("lets the only tab that fits give way, so neither it nor More is clipped", () => {
    // Room for More and part of one tab: the current tab stays, and shrinks with an ellipsis.
    withLayout(150, () => {
      render(<TabNav items={sections} activeId="new" label="Views" Link={Link} />);
      const link = tabLink(/New from Zoho/);
      expect(link).toHaveClass("min-w-0");
      expect(link).not.toHaveClass("shrink-0");
      expect(link.closest("li")).toHaveClass("min-w-0");
      expect(link.querySelector("span")).toHaveClass("truncate");
      // More keeps its full width and says how many tabs it holds.
      const more = screen.getByRole("button", { name: "More views, 2" });
      expect(more.closest("li")).toHaveClass("shrink-0");
      expect(screen.queryByRole("link", { name: /Needs a decision/ })).toBeNull();
    });
  });

  it("keeps room for the focus ring inside the clipping nav", () => {
    withLayout(400, () => {
      render(<TabNav items={sections} activeId="new" label="Views" Link={Link} />);
      expect(screen.getByRole("navigation", { name: "Views" })).toHaveClass(
        "overflow-hidden",
        "-m-[4px]",
        "p-[4px]",
      );
    });
  });

  it("keeps every tab at full width while more than one fits", () => {
    withLayout(400, () => {
      render(<TabNav items={sections} activeId="new" label="Views" Link={Link} />);
      for (const name of [/New from Zoho/, /Needs a decision/]) {
        expect(tabLink(name)).toHaveClass("shrink-0");
        expect(tabLink(name).closest("li")).toHaveClass("shrink-0");
      }
      expect(screen.getByRole("button", { name: "More views, 1" })).toBeInTheDocument();
    });
  });

  it("shows no More at all when every tab fits", () => {
    withLayout(900, () => {
      render(<TabNav items={sections} activeId="new" label="Views" Link={Link} />);
      expect(screen.queryByRole("button", { name: /^More/ })).toBeNull();
      expect(screen.getAllByRole("link")).toHaveLength(3);
    });
  });
});
