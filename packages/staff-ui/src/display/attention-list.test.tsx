import { PlainLink } from "@auction/ui/lax";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AttentionList } from "./attention-list.js";

describe("AttentionList", () => {
  it("lists only the queues with something waiting, each linking to its filtered list", () => {
    render(
      <AttentionList
        Link={PlainLink}
        items={[
          {
            id: "unpacked",
            label: "orders paid over 48 hours ago, not packed",
            count: 7,
            href: "/orders?status=paid&age=48h",
            oldest: "oldest 3 days",
            tone: "warning",
          },
          { id: "kyc", label: "KYC reviews waiting", count: 0, href: "/kyc" },
          { id: "payouts", label: "payouts failed", count: 1200, href: "/payouts?status=failed" },
        ]}
      />,
    );
    const card = screen.getByRole("region", { name: "Needs attention" });
    const links = within(card).getAllByRole("link");
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute("href", "/orders?status=paid&age=48h");
    expect(links[0]).toHaveTextContent("7orders paid over 48 hours ago, not packedoldest 3 days");
    expect(links[1]).toHaveTextContent("1,200");
    expect(within(card).queryByText("KYC reviews waiting")).not.toBeInTheDocument();
  });

  it("keeps an item at zero when nothing left is the problem", () => {
    render(
      <AttentionList
        Link={PlainLink}
        items={[
          {
            id: "low",
            label: "Night garden: prints on sale",
            count: 0,
            href: "/artworks/a#stock",
            tone: "warning",
            keepWhenZero: true,
          },
        ]}
      />,
    );
    expect(screen.getByRole("link")).toHaveTextContent("0Night garden: prints on sale");
    expect(screen.queryByText("Nothing needs you right now.")).not.toBeInTheDocument();
  });

  it("says when nothing needs anyone, rather than showing zeros", () => {
    render(
      <AttentionList Link={PlainLink} items={[{ id: "a", label: "x", count: 0, href: "/" }]} />,
    );
    expect(screen.getByText("Nothing needs you right now.")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("closes with a summary and an action when given a footer, and not otherwise", () => {
    const items = [{ id: "a", label: "x", count: 2, href: "/a" }];
    const { rerender } = render(<AttentionList Link={PlainLink} items={items} />);
    expect(screen.queryByRole("link", { name: /Open Works/ })).toBeNull();
    rerender(
      <AttentionList
        Link={PlainLink}
        items={items}
        footer={{ summary: "All 50 in Works", actionLabel: "Open Works", href: "/works" }}
      />,
    );
    expect(screen.getByText("All 50 in Works")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Works" })).toHaveAttribute("href", "/works");
  });

  it("keeps a queue whose count could not be read, with a dash and never a 0", () => {
    render(
      <AttentionList
        Link={PlainLink}
        items={[{ id: "a", label: "payments waiting", count: 0, href: "/a", unavailable: true }]}
      />,
    );
    const link = screen.getByRole("link");
    expect(link).toHaveTextContent("—payments waiting");
    expect(within(link).getByRole("img", { name: "Count unavailable" })).toBeInTheDocument();
    expect(screen.queryByText("Nothing needs you right now.")).not.toBeInTheDocument();
  });

  it("marks a row past its legal date with a warning icon, and shows a description", () => {
    render(
      <AttentionList
        Link={PlainLink}
        description="Your areas"
        items={[{ id: "a", label: "data requests", count: 2, href: "/a", legal: true }]}
      />,
    );
    expect(screen.getByRole("img", { name: "Past its legal date" })).toBeInTheDocument();
    expect(screen.getByText("Your areas")).toBeInTheDocument();
  });

  it("draws loading and failed at one header and one size, so the card does not move", () => {
    const common = { Link: PlainLink, title: "Needs you", description: "Your areas", items: [] };
    const header = () => document.querySelector("h2")?.parentElement?.outerHTML;
    const { rerender } = render(<AttentionList {...common} state="loading" />);
    const loadingHeader = header();
    expect(screen.getByRole("region", { name: "Needs you" })).toHaveAttribute("aria-busy", "true");
    expect(document.querySelectorAll("li")).toHaveLength(6);
    rerender(
      <AttentionList
        {...common}
        state="error"
        listName="Works"
        listProper
        listHref="/works"
        retry={<button type="button">Try again</button>}
      />,
    );
    expect(header()).toBe(loadingHeader);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Needs you could not load");
    expect(alert).toHaveTextContent("The rest of Home is up to date. Try again, or open Works.");
    expect(within(alert).getByRole("link", { name: "Works" })).toHaveAttribute("href", "/works");
    // Five rows and a closing line of 44px, with the rules between them.
    expect(alert.style.minHeight).toBe(`${6 * 44 + 5}px`);
    rerender(
      <AttentionList
        {...common}
        items={[{ id: "a", label: "x", count: 2, href: "/a" }]}
        footer={{ summary: "All 2 in Works", actionLabel: "Open Works", href: "/works" }}
      />,
    );
    expect(header()).toBe(loadingHeader);
  });

  it("keeps a gap between the description's text and a badge that follows it", () => {
    render(
      <AttentionList
        Link={PlainLink}
        description={
          <>
            Everyone's queues
            <span>View only</span>
          </>
        }
        items={[]}
      />,
    );
    expect(screen.getByText("View only").parentElement?.className).toMatch(/gap-x-2/);
  });
});
