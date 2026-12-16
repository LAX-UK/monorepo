import { cleanup, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RecordList, RecordRow, RecordRowMedia } from "./record-row.js";

function row(ui: React.ReactElement) {
  render(<RecordList aria-label="Records">{ui}</RecordList>);
  return screen.getByRole("listitem");
}

describe("RecordRow", () => {
  it("lays out by the width of its list, not the window", () => {
    render(
      <RecordList aria-label="Consignments">
        <RecordRow title="Untitled" />
      </RecordList>,
    );
    const list = screen.getByRole("list", { name: "Consignments" });
    expect(list.className).toContain("@container");
  });

  it("opens the record from a title link that covers the whole row", () => {
    const li = row(<RecordRow title="Blue horizon" href="/selling/consignments/1" />);
    const link = within(li).getByRole("link", { name: "Blue horizon" });
    expect(link).toHaveAttribute("href", "/selling/consignments/1");
    expect(link.className).toContain("after:absolute");
    expect(link.className).toContain("after:inset-0");
    // The row draws the focus ring for its link, inside its own edge.
    expect(li.className).toContain("has-[[data-record-link]:focus-visible]:outline-2");
  });

  it("uses the link component it is given", () => {
    function AppLink(props: { href: string; className?: string; children?: React.ReactNode }) {
      return <a {...props} data-app-link />;
    }
    const li = row(<RecordRow title="Lot 4" href="/lots/4" linkAs={AppLink} />);
    expect(within(li).getByRole("link")).toHaveAttribute("data-app-link");
  });

  it("is static without an href", () => {
    const li = row(<RecordRow title="Payout, March 2026" />);
    expect(within(li).queryByRole("link")).toBeNull();
    expect(li.className).not.toContain("hover:");
  });

  it("puts a silent dot between the facts, dropping empty ones", () => {
    const li = row(<RecordRow title="Work" meta={["Lot 12", null, "", "Spring sale", false]} />);
    const meta = li.querySelector("[data-record-meta]") as HTMLElement;
    const facts = [...meta.querySelectorAll("[data-record-fact]")];
    expect(facts.map((fact) => fact.textContent)).toEqual(["Lot 12", "Spring sale"]);
    // The dot is drawn in front of each fact with empty alternative text, so readers skip it.
    for (const fact of facts) expect(fact.className).toContain("before:content-['·'_/_'']");
  });

  it("starts each wrapped line with a fact, not a dot", () => {
    const li = row(<RecordRow title="Work" meta={["Lot 12", "Spring sale"]} />);
    const meta = li.querySelector("[data-record-meta]") as HTMLElement;
    // The line is shifted left by one dot's width and clipped, hiding the dot that opens it.
    expect(meta.className).toContain("overflow-hidden");
    expect((meta.firstElementChild as HTMLElement).className).toContain("-ml-4");
    expect((meta.querySelector("[data-record-fact]") as HTMLElement).className).toContain(
      "before:w-4",
    );
  });

  it("keeps facts on one line when wide, truncating only the named fact, in tabular figures", () => {
    const long = "The Annual Spring Sale of Modern and Post-War British Art and Design, Part Two";
    const li = row(
      <RecordRow title="Work" meta={["Lot 12", long, null, "Max £1,200"]} metaShrink={1} />,
    );
    const meta = li.querySelector("[data-record-meta]") as HTMLElement;
    expect(meta.className).toContain("tabular-nums");
    expect((meta.firstElementChild as HTMLElement).className).toContain("@2xl:flex-nowrap");
    const facts = [...meta.querySelectorAll<HTMLElement>("[data-record-fact]")];
    expect(facts.map((f) => f.className.includes("@2xl:shrink-0"))).toEqual([true, false, true]);
    // The long name still truncates, and every fact keeps its separator dot.
    expect(facts[1]?.textContent).toBe(long);
    expect(facts[1]?.firstElementChild?.className).toContain("truncate");
    for (const fact of facts) expect(fact.className).toContain("before:content-['·'_/_'']");
  });

  it("wraps facts at every width without metaShrink", () => {
    const li = row(<RecordRow title="Work" meta={["Lot 12", "Spring sale"]} />);
    const meta = li.querySelector("[data-record-meta]") as HTMLElement;
    expect(meta.className).not.toContain("tabular-nums");
    expect((meta.firstElementChild as HTMLElement).className).not.toContain("flex-nowrap");
  });

  it("draws no facts line when there are none", () => {
    const li = row(<RecordRow title="Work" meta={[null]} />);
    expect(li.querySelector("[data-record-meta]")).toBeNull();
  });

  it("keeps its controls above the row link so they stay clickable", () => {
    const li = row(
      <RecordRow
        title="Work"
        href="/w"
        action={<button type="button">Pay now</button>}
        menu={<button type="button">More</button>}
      />,
    );
    for (const name of ["Pay now", "More"]) {
      const wrapper = within(li).getByRole("button", { name }).parentElement as HTMLElement;
      expect(wrapper.className).toContain("relative");
      expect(wrapper.className).toContain("z-10");
    }
  });

  describe("in a narrow list", () => {
    it("lets the title and facts shrink and truncate instead of widening the row", () => {
      const li = row(
        <RecordRow
          title="A very long title that would otherwise push the row past the edge of the card"
          meta={["A long sale name that keeps going", "Lot 1200"]}
          status={<span>Needs changes</span>}
        />,
      );
      const body = li.querySelector("p")?.parentElement as HTMLElement;
      expect(body.className).toContain("min-w-0");
      expect(li.querySelector("p")?.className).toContain("truncate");
      const meta = li.querySelector("[data-record-meta]") as HTMLElement;
      expect(meta.firstElementChild?.className).toContain("flex-wrap");
      for (const fact of meta.querySelectorAll("[data-record-fact]")) {
        expect(fact.className).toContain("min-w-0");
        expect(fact.firstElementChild?.className).toContain("truncate");
      }
    });

    it("moves the status, figure and action under the title, wrapping as needed", () => {
      const li = row(
        <RecordRow
          title="Work"
          status={<span>Paid</span>}
          value="£4,200"
          action={<button type="button">Statement</button>}
        />,
      );
      const foot = li.querySelector("[data-record-foot]") as HTMLElement;
      // Stacked and wrapping by default; on one line only from the wide container size.
      expect(foot.className).toContain("flex-wrap");
      expect(foot.className).toContain("@2xl:flex-nowrap");
      expect(foot.parentElement?.className).toContain("flex-col");
      expect(foot.parentElement?.className).toContain("@2xl:flex-row");
      expect(foot).toHaveTextContent("£4,200");
    });

    it("draws no foot when there is nothing to put in it", () => {
      const li = row(<RecordRow title="Work" />);
      expect(li.querySelector("[data-record-foot]")).toBeNull();
    });
  });

  describe("actionBeside", () => {
    const action = <a href="/file.pdf">Download</a>;

    it("keeps the action on the title's line when narrow, in its own column", () => {
      const li = row(<RecordRow title="Statement" status="Ready" actionBeside action={action} />);
      const slot = li.querySelector("[data-record-action]") as HTMLElement;
      expect(slot.className).toContain("col-start-2");
      expect(slot.className).toContain("row-start-1");
      expect(slot.className).not.toContain("ml-auto");
      // The status follows under the facts; the foot joins the grid on a narrow list.
      expect(li.querySelector("[data-record-foot]")?.className).toMatch(/(^|\s)contents(\s|$)/);
      expect(li.querySelector("[data-record-status]")?.className).toContain("col-start-1");
    });

    it("leaves other rows as they were", () => {
      const li = row(<RecordRow title="Statement" action={action} />);
      const slot = li.querySelector("[data-record-action]") as HTMLElement;
      expect(slot.className).toContain("ml-auto");
      expect(slot.className).not.toContain("col-start-2");
    });
  });

  describe("needsYou", () => {
    const action = <button type="button">Bid £3,200.00</button>;

    it("shows an aligned row's action full width under its facts when narrow", () => {
      const li = row(<RecordRow title="Work" aligned needsYou action={action} />);
      const slot = li.querySelector("[data-record-action]") as HTMLElement;
      expect(slot).toHaveAttribute("data-needs-you");
      // Not hidden on a narrow list, a line of its own, and the button fills it.
      expect(slot.className).not.toMatch(/(^|\s)hidden(\s|$)/);
      expect(slot.className).toContain("basis-full");
      expect(slot.className).toContain("[&>*]:w-full");
      // Wide, it returns to the aligned column.
      expect(slot.className).toContain("@2xl:w-40");
    });

    it("leaves the action out of a narrow row otherwise", () => {
      const li = row(<RecordRow title="Work" aligned action={action} />);
      const slot = li.querySelector("[data-record-action]") as HTMLElement;
      expect(slot).not.toHaveAttribute("data-needs-you");
      expect(slot.className).toMatch(/(^|\s)hidden(\s|$)/);
    });

    it("does nothing without an action", () => {
      const li = row(<RecordRow title="Work" aligned needsYou action={null} />);
      expect(li.querySelector("[data-needs-you]")).toBeNull();
    });
  });

  it("puts detail under the row: full width when narrow, under the title when wide", () => {
    const li = row(
      <RecordRow
        title="Work"
        leading={<RecordRowMedia>x</RecordRowMedia>}
        detail={<p>Step 2 of 4</p>}
      />,
    );
    const detail = li.querySelector("[data-record-detail]") as HTMLElement;
    expect(detail).toHaveTextContent("Step 2 of 4");
    expect(detail.parentElement).toBe(li);
    // 48px thumbnail plus the 16px gap of the wide row.
    expect(detail.className).toContain("@2xl:pl-16");
  });

  it("names each figure with its label, value first, before the status", () => {
    const li = row(
      <RecordRow
        title="Sun over Arles"
        figures={[
          { value: "£6,800", label: "current bid" },
          { value: "£6,200", label: "your maximum" },
        ]}
        status={<span data-testid="status">Outbid</span>}
      />,
    );
    const figures = li.querySelector("[data-record-figures]") as HTMLElement;
    expect(figures.tagName).toBe("DL");
    const terms = [...figures.querySelectorAll("dt")].map((dt) => dt.textContent);
    const values = [...figures.querySelectorAll("dd")].map((dd) => dd.textContent);
    expect(terms).toEqual(["current bid", "your maximum"]);
    expect(values).toEqual(["£6,800", "£6,200"]);
    // A narrow list shows the lead figure only; a wide one lines them all up in fixed cells.
    const [lead, second] = [...figures.children] as HTMLElement[];
    expect(lead?.className).not.toContain("hidden");
    expect(second?.className).toContain("hidden @2xl:flex");
    expect(lead?.className).toContain("@2xl:w-28");
    expect(
      figures.compareDocumentPosition(within(li).getByTestId("status")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("reads a date figure label first on a narrow list and value first on a wide one", () => {
    const li = row(
      <RecordRow
        title="Night harbour"
        figures={[{ value: "12 Nov", label: "choose by", labelFirst: true }]}
      />,
    );
    const term = li.querySelector("[data-record-figures] dt") as HTMLElement;
    const value = li.querySelector("[data-record-figures] dd") as HTMLElement;
    expect(term.className).toContain("order-1 @2xl:order-2");
    expect(value.className).toContain("order-2 @2xl:order-1");
  });

  it("says a missing figure in muted words, keeping its label for readers only", () => {
    const li = row(
      <RecordRow
        title="Downs after rain"
        figures={[{ value: "Estimate after review", label: "estimate", pending: true }]}
      />,
    );
    const term = li.querySelector("[data-record-figures] dt") as HTMLElement;
    const value = li.querySelector("[data-record-figures] dd") as HTMLElement;
    expect(term.className).toBe("sr-only");
    expect(value.className).toContain("text-lax-muted");
    expect(value.className).not.toContain("truncate");
  });

  it("gives the record link a target of at least 24px without moving the title", () => {
    const li = row(<RecordRow title="Ceramic vessel" href="/r/1" />);
    const link = li.querySelector("[data-record-link]") as HTMLElement;
    expect(link.className).toContain("block");
    expect(link.className).toContain("py-[3px]");
    expect(link.className).toContain("-my-[3px]");
  });

  it("keeps the status and action columns on an aligned row that has neither", () => {
    const li = row(
      <RecordRow
        title="Tidal study"
        figures={[{ value: "£1,450", label: "current bid" }]}
        action={null}
        aligned
      />,
    );
    const status = li.querySelector("[data-record-status]") as HTMLElement;
    const action = li.querySelector("[data-record-action]") as HTMLElement;
    // Hidden in a narrow list, a fixed column in a wide one.
    expect(status.className).toContain("hidden");
    expect(status.className).toContain("@2xl:w-32");
    expect(action.className).toContain("@2xl:w-40");
  });
});

describe("RecordRowMedia", () => {
  it("is a 48px square, hidden from readers, with a hairline inside its edge", () => {
    render(
      <RecordRowMedia>
        <img alt="" src="/a.jpg" />
      </RecordRowMedia>,
    );
    const media = document.querySelector("img")?.parentElement as HTMLElement;
    expect(media).toHaveAttribute("aria-hidden", "true");
    expect(media.className).toContain("size-12");
    expect(media.className).toContain("after:ring-inset");
  });
});

describe("RecordRow figure notes and narrow facts", () => {
  it("puts a note in the label's place and keeps the label for readers", () => {
    render(
      <RecordList aria-label="Bids">
        <RecordRow
          title="Lot"
          figures={[{ value: "Thu 12 Nov", label: "closes", note: "20:00 in Cairo" }]}
        />
      </RecordList>,
    );
    expect(screen.getByText("20:00 in Cairo")).toBeInTheDocument();
    expect(screen.getByText("closes").className).toContain("sr-only");
  });

  it("adds a fact that only a narrow row shows", () => {
    render(
      <RecordList aria-label="Bids">
        <RecordRow title="Lot" meta={["Lot 6"]} metaNarrow="20:00 in Cairo" />
      </RecordList>,
    );
    expect(screen.getByText("20:00 in Cairo").closest("[data-record-fact]")?.className).toContain(
      "@2xl:hidden",
    );
    expect(screen.getByText("Lot 6").closest("[data-record-fact]")?.className).not.toContain(
      "@2xl:hidden",
    );
  });

  it("makes a figure cell roomy only while the visitor's clock is away from London's", () => {
    render(
      <RecordList aria-label="Bids">
        <RecordRow
          title="Lot"
          figures={[{ value: "Thu 12 Nov", label: "closes", roomyWhenAway: true }]}
        />
      </RecordList>,
    );
    expect(screen.getByText("Thu 12 Nov").parentElement?.className).toContain(
      "[html.tz-away_&]:@2xl:w-36",
    );
  });
});

describe("RecordRow hiddenNarrow figures", () => {
  it("leaves a dash-only figure out of a narrow row, but keeps its wide cell", () => {
    render(
      <RecordList aria-label="Bids">
        <RecordRow
          title="Lot"
          figuresNarrow="all"
          figures={[
            { id: "current", value: "–", label: "current bid", hiddenNarrow: true },
            { id: "max", value: "£56,000.00", label: "your maximum" },
          ]}
          status={<span>Maximum set</span>}
        />
      </RecordList>,
    );
    const cells = [...(document.querySelector("[data-record-figures]")?.children ?? [])];
    expect(cells[0]?.className).toContain("hidden @2xl:flex");
    expect(cells[1]?.className).toContain("whitespace-nowrap");
  });
});

describe("RecordRow figuresNarrow", () => {
  const figures = [
    { id: "hammer", value: "£82,000.00", label: "hammer" },
    { id: "receive", value: "After payment", label: "you receive", pending: true },
  ];

  it("shows only the lead figure on a narrow row by default, after the status", () => {
    render(
      <RecordList aria-label="Sold">
        <RecordRow title="Lot" figures={figures} status={<span>Sold</span>} />
      </RecordList>,
    );
    const cells = [...(document.querySelector("[data-record-figures]")?.children ?? [])];
    expect(cells[1]?.className).toContain("hidden @2xl:flex");
    expect(document.querySelector("[data-record-status]")?.className).toContain("-order-1");
    expect(screen.getByText("you receive").className).toBe("sr-only");
  });

  it("shows every figure on a narrow row, each kept whole, then the status", () => {
    render(
      <RecordList aria-label="Sold">
        <RecordRow title="Lot" figures={figures} figuresNarrow="all" status={<span>Sold</span>} />
      </RecordList>,
    );
    const list = document.querySelector("[data-record-figures]") as HTMLElement;
    expect(list.className).toContain("flex-wrap");
    for (const cell of list.children) {
      expect(cell.className).toContain("whitespace-nowrap");
      expect(cell.className).toContain("before:content-['·'_/_'']");
      expect(cell.className).not.toContain("hidden");
    }
    // The figures take their own line; the status is not moved ahead of them.
    expect(list.parentElement?.className).toContain("basis-full");
    expect(document.querySelector("[data-record-status]")?.className).not.toContain("-order-1");
    // A pending figure reads label first on a narrow row and stays for readers when wide.
    const label = screen.getByText("you receive");
    expect(label.className).toContain("order-1");
    expect(label.className).toContain("@2xl:sr-only");
    // Its words carry the figure's weight on a narrow row, and stay muted in a wide cell.
    const value = screen.getByText("After payment");
    expect(value.className).toContain("font-medium text-lax-fg");
    expect(value.className).toContain("@2xl:text-lax-muted");
  });
});

describe("RecordList grouped variant", () => {
  it("shows a label that names the list and a footer note", () => {
    render(
      <RecordList variant="inset" label="Payouts" footer="Paid within 7 days.">
        <RecordRow title="March" value="£1,200" />
      </RecordList>,
    );
    const list = screen.getByRole("list", { name: "Payouts" });
    expect(list.className).toContain("@container");
    expect(list.className).toContain("bg-lax-sunken");
    expect(screen.getByText("Paid within 7 days.")).toBeInTheDocument();
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
  });

  it("keeps an explicit aria-label over the visible label", () => {
    render(
      <RecordList variant="inset" label="Payouts" aria-label="All payouts">
        <RecordRow title="March" />
      </RecordList>,
    );
    expect(screen.getByRole("list", { name: "All payouts" })).toBeInTheDocument();
  });
});

describe("RecordRow as a simple list row", () => {
  it("shows title, a facts line and a value with one link target", () => {
    const li = row(<RecordRow title="Invoice 14" meta={["Due 3 Dec"]} value="£90" href="/i/14" />);
    expect(within(li).getAllByRole("link")).toHaveLength(1);
    expect(li).toHaveTextContent("Due 3 Dec");
    expect(li).toHaveTextContent("£90");
  });

  it("keeps a menu control outside the title link", () => {
    const li = row(<RecordRow title="Lot" href="/l" menu={<button type="button">More</button>} />);
    const link = within(li).getByRole("link");
    expect(link.contains(within(li).getByRole("button", { name: "More" }))).toBe(false);
  });
});

describe("RecordRow inset rows", () => {
  const inset = (ui: React.ReactElement) =>
    render(
      <RecordList variant="inset" label="Bid settings">
        {ui}
      </RecordList>,
    ).container.querySelector("li") as HTMLElement;

  it("keeps the old list row's 44px height, not the record row's 56px", () => {
    const li = inset(<RecordRow variant="inset" title="Bidding limits" href="/s" />);
    expect(li.className).toContain("min-h-[var(--tap-target-min,44px)]");
    expect(li.className).not.toContain("min-h-14");
    expect(li.className).not.toContain("@2xl:px-5");
    expect(li.className).toContain("py-3");
    expect(within(li).getByText("Bidding limits").closest("p")?.className).toContain("leading-5");
  });

  it("lets a title and its note wrap instead of truncating", () => {
    const li = inset(
      <RecordRow variant="inset" title="Auction alerts" meta={["Manage your account"]} />,
    );
    expect(within(li).getByText("Auction alerts").className).not.toContain("truncate");
    expect(li.querySelector("[data-record-meta]")?.className).toContain("text-lax-12");
    expect(li.querySelector("[data-record-meta] .truncate")).toBeNull();
  });

  it("draws no divider between grouped rows, as the old settings list did", () => {
    render(
      <RecordList variant="inset" aria-label="Settings">
        <RecordRow variant="inset" title="A" />
        <RecordRow variant="inset" title="B" />
      </RecordList>,
    );
    expect(screen.getByRole("list").className).not.toContain("divide-y");
  });

  it("keeps the card list's dividers", () => {
    row(<RecordRow title="A" />);
    expect(screen.getByRole("list").className).toContain("divide-y");
  });

  it("keeps the card row at 56px", () => {
    const li = row(<RecordRow title="Lot" />);
    expect(li.className).toContain("min-h-14");
  });

  it("marks the current row: aria-current on the link and the selected fill", () => {
    const li = inset(<RecordRow variant="inset" title="Bidding limits" href="/s" current />);
    expect(within(li).getByRole("link")).toHaveAttribute("aria-current", "page");
    expect(li.className).toContain("bg-lax-selected");
    expect(li.className).toContain("ring-1");
    expect(li.className).toContain("ring-lax-line-strong");
    expect(li).toHaveAttribute("data-current");
  });

  it("does not mark a row that is not current", () => {
    const li = inset(<RecordRow variant="inset" title="Bidding limits" href="/s" />);
    expect(within(li).getByRole("link")).not.toHaveAttribute("aria-current");
    expect(li.className).not.toContain("bg-lax-selected");
  });

  it("passes aria-current, rel and target to a custom link component", () => {
    const seen: Record<string, unknown>[] = [];
    const Custom = (props: {
      href: string;
      className?: string;
      children?: React.ReactNode;
      "aria-current"?: "page";
      rel?: string;
      target?: string;
    }) => {
      seen.push(props);
      const { children, ...rest } = props;
      return (
        <a {...rest} data-custom>
          {children}
        </a>
      );
    };
    const li = inset(
      <RecordRow
        variant="inset"
        title="lax account"
        href="https://account.example"
        linkAs={Custom}
        rel="noopener noreferrer"
        target="_blank"
        current
      />,
    );
    const link = within(li).getByRole("link");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("aria-current", "page");
    expect(seen.length).toBeGreaterThan(0);
  });

  it("omits rel and target when not given", () => {
    const li = inset(<RecordRow variant="inset" title="A" href="/a" />);
    const link = within(li).getByRole("link");
    expect(link).not.toHaveAttribute("rel");
    expect(link).not.toHaveAttribute("target");
  });

  it("draws a decorative trailing mark that is hidden and takes no clicks", () => {
    const li = inset(
      <RecordRow
        variant="inset"
        title="Bidding limits"
        href="/s"
        trailing={<svg data-testid="chev" />}
      />,
    );
    const slot = li.querySelector("[data-record-trailing]") as HTMLElement;
    expect(slot).toHaveAttribute("aria-hidden", "true");
    expect(slot.className).toContain("pointer-events-none");
    expect(slot.className).toContain("text-lax-muted");
    expect(slot).toContainElement(screen.getByTestId("chev"));
    expect(within(li).getAllByRole("link")).toHaveLength(1);
  });

  it("inks the trailing mark of the current row", () => {
    const li = inset(<RecordRow variant="inset" title="A" href="/a" current trailing={<svg />} />);
    expect(li.querySelector("[data-record-trailing]")?.className).toContain("text-lax-ink");
  });

  it("reproduces the old row's hover: neutral fill at 60%, not the card row's sunken fill", () => {
    const a = inset(<RecordRow variant="inset" title="A" href="/a" />);
    expect(a.className).toContain("hover:bg-lax-neutral-bg/60");
    cleanup();
    const b = row(<RecordRow title="B" href="/b" />);
    expect(b.className).toContain("hover:bg-lax-sunken");
    expect(b.className).not.toContain("hover:bg-lax-hover");
  });
});

describe("RecordRowMedia fill", () => {
  it("uses the neutral fill the old thumbnail resolved to in the workspace shell", () => {
    const { container } = render(<RecordRowMedia>x</RecordRowMedia>);
    const el = container.firstElementChild as HTMLElement;
    expect(el.className).toContain("bg-lax-neutral-bg");
    expect(el.className).not.toContain("bg-lax-sunken");
  });
});
