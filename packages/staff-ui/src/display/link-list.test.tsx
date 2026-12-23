import { PlainLink } from "@auction/ui/lax";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LinkList } from "./link-list.js";

describe("LinkList", () => {
  it("names the card and links each place, with a count only when something waits", () => {
    render(
      <LinkList
        title="Finance tools"
        Link={PlainLink}
        items={[
          {
            id: "payouts",
            label: "Payouts",
            description: "Transfers to sellers",
            href: "/payouts",
            count: 3,
          },
          { id: "xero", label: "Xero", href: "/xero", count: 0 },
        ]}
      />,
    );
    const nav = screen.getByRole("navigation", { name: "Finance tools" });
    const links = within(nav).getAllByRole("link");
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute("href", "/payouts");
    expect(links[0]).toHaveTextContent("PayoutsTransfers to sellers3");
    expect(links[1]).toHaveTextContent(/^Xero$/);
  });

  it("renders nothing without places", () => {
    const { container } = render(<LinkList title="Empty" Link={PlainLink} items={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("ends in the same closing line as AttentionList, and not otherwise", () => {
    const items = [{ id: "a", label: "A task", href: "/a" }];
    const { rerender } = render(
      <LinkList title="Assigned to you" Link={PlainLink} items={items} />,
    );
    expect(screen.queryByRole("link", { name: "Open Works" })).toBeNull();
    rerender(
      <LinkList
        title="Assigned to you"
        Link={PlainLink}
        items={items}
        footer={{ summary: "All 8 assigned to you", actionLabel: "Open Works", href: "/works" }}
      />,
    );
    expect(screen.getByText("All 8 assigned to you")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Works" })).toHaveAttribute("href", "/works");
  });

  it("draws loading and failed with the card's header and a placeholder height", () => {
    const footer = { summary: "All 8", actionLabel: "Open Works", href: "/works" };
    const { rerender } = render(
      <LinkList
        title="Assigned to you"
        Link={PlainLink}
        items={[]}
        footer={footer}
        state="loading"
      />,
    );
    expect(screen.getByRole("region", { name: "Assigned to you" })).toHaveAttribute(
      "aria-busy",
      "true",
    );
    const header = document.querySelector("h2")?.parentElement?.outerHTML;
    rerender(
      <LinkList
        title="Assigned to you"
        Link={PlainLink}
        items={[]}
        footer={footer}
        state="error"
        listName="Works"
        listHref="/works"
        retry={<button type="button">Try again</button>}
      />,
    );
    expect(document.querySelector("h2")?.parentElement?.outerHTML).toBe(header);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Assigned to you could not load");
    expect(within(alert).getByRole("button", { name: "Try again" })).toBeInTheDocument();
    // Three rows of 56px and the closing line of 44px, with the rules between them.
    expect(alert.style.minHeight).toBe(`${3 * 56 + 44 + 3}px`);
  });
});
