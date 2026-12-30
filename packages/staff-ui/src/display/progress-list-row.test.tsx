import { PlainLink, TooltipProvider } from "@auction/ui/lax";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ProgressList, ProgressListRow } from "./progress-list-row.js";

const row = (over: Partial<React.ComponentProps<typeof ProgressListRow>> = {}) => (
  <ProgressListRow
    Link={PlainLink}
    href="/sales/1"
    title="Watches"
    department="Watches"
    cover={null}
    dates="Opens Thu 24 Dec · In 3 days"
    progressLabel="96 of 120 published"
    value={96}
    max={120}
    status={{ tone: "warning", label: "2 blockers" }}
    {...over}
  />
);

const renderRow = (over: Partial<React.ComponentProps<typeof ProgressListRow>> = {}) =>
  render(
    <TooltipProvider>
      <ProgressList title="Sales">{row(over)}</ProgressList>
    </TooltipProvider>,
  );

describe("ProgressListRow", () => {
  it("is one link to the record, with department, dates and progress in words", () => {
    renderRow();
    const link = screen.getByRole("link", { name: "Watches" });
    expect(link).toHaveAttribute("href", "/sales/1");
    expect(link.className).toContain("after:absolute");
    expect(screen.getByText("Watches · Opens Thu 24 Dec · In 3 days")).toBeInTheDocument();
    expect(screen.getByText("96 of 120 published")).toBeInTheDocument();
  });

  it("lists the blockers in the badge's tooltip, on keyboard focus", async () => {
    renderRow({ blockers: ["24 lots have no estimate", "Essay not approved"] });
    await userEvent.tab(); // the link
    await userEvent.tab(); // the badge
    const tip = await screen.findByRole("tooltip");
    expect(tip).toHaveTextContent("24 lots have no estimate; Essay not approved");
  });

  it("has no tooltip stop when nothing blocks", () => {
    renderRow({ status: { tone: "success", label: "Ready" } });
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(within(screen.getByRole("listitem")).queryByRole("tooltip")).toBeNull();
  });

  it("shows tags", () => {
    renderRow({ tags: ["On ATG"] });
    expect(screen.getByText("On ATG")).toBeInTheDocument();
  });

  it("draws tags with the kit's badge", () => {
    renderRow({ tags: ["On ATG"] });
    expect(screen.getByText("On ATG").closest("[data-tone]")).toHaveAttribute(
      "data-tone",
      "neutral",
    );
  });

  it("aligns the phone badge row under the text with a derived offset, not a pixel value", () => {
    renderRow();
    const badgeRow = screen.getByText("2 blockers").closest(".max-sm\\:pl-17");
    expect(badgeRow).not.toBeNull();
    expect(document.body.innerHTML).not.toContain("68px");
  });

  it("has no axe violations", async () => {
    const axe = (await import("axe-core")).default;
    const { container } = renderRow({ blockers: ["x"], tags: ["On ATG"] });
    const results = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });
});

describe("ProgressList states", () => {
  it("says there are no sales and offers the first one only to people who can create them", () => {
    const { rerender } = render(
      <ProgressList title="Sales" canCreate createHref="/sales/new" Link={PlainLink} />,
    );
    expect(screen.getByText("No sales yet")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Create a sale, add its lots, then publish it. Live and upcoming sales appear here with what still needs doing.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create your first sale" })).toHaveAttribute(
      "href",
      "/sales/new",
    );
    rerender(<ProgressList title="Sales" createHref="/sales/new" Link={PlainLink} />);
    expect(screen.getByText("No sales yet")).toBeInTheDocument();
    // Someone who cannot create sales is never told to create one.
    expect(
      screen.getByText("Live and upcoming sales appear here with what still needs doing."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Create a sale/)).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("draws three skeleton rows at the row height, then an error of the same height", () => {
    const { container, rerender } = render(<ProgressList title="Sales" state="loading" />);
    expect(screen.getByRole("region", { name: "Sales" })).toHaveAttribute("aria-busy", "true");
    const rows = container.querySelectorAll("li.min-h-20");
    expect(rows).toHaveLength(3);
    rerender(
      <ProgressList
        title="Sales"
        state="error"
        listHref="/sales"
        retry={<button type="button">Try again</button>}
        Link={PlainLink}
      />,
    );
    const alert = screen.getByRole("alert");
    expect(alert.className).toContain("min-h-60");
    expect(alert).toHaveTextContent("Sales could not load");
    expect(alert).toHaveTextContent(
      "The rest of Home is up to date. Try again, or open the sales list.",
    );
    expect(within(alert).getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("puts the description under the title in every state, so the header never changes size", () => {
    const header = () => document.querySelector("h2")?.parentElement?.outerHTML;
    const { rerender } = render(
      <ProgressList title="Sales" description="Live and coming up" state="loading" />,
    );
    const loading = header();
    expect(loading).toContain("Live and coming up");
    rerender(<ProgressList title="Sales" description="Live and coming up" state="error" />);
    expect(header()).toBe(loading);
    rerender(<ProgressList title="Sales" description="Live and coming up" />);
    expect(header()).toBe(loading);
  });
});

describe("ProgressList toolbar", () => {
  const toolbar = <button type="button">Filter</button>;

  it.each(["ready", "loading", "error"] as const)(
    "draws the toolbar inside the card in the %s state",
    (state) => {
      render(
        <ProgressList title="Sales" state={state} toolbar={toolbar} Link={PlainLink}>
          {state === "ready" ? <li>Row</li> : null}
        </ProgressList>,
      );
      const card = screen.getByRole("region", { name: "Sales" });
      expect(within(card).getByRole("button", { name: "Filter" })).toBeInTheDocument();
    },
  );

  it("draws it above the empty copy, and nothing when it is not given", () => {
    const { unmount } = render(<ProgressList title="Sales" toolbar={toolbar} Link={PlainLink} />);
    const card = screen.getByRole("region", { name: "Sales" });
    expect(within(card).getByRole("button", { name: "Filter" })).toBeInTheDocument();
    expect(card).toHaveTextContent("No sales yet");
    unmount();
    render(<ProgressList title="Sales" Link={PlainLink} />);
    expect(screen.queryByRole("button", { name: "Filter" })).toBeNull();
  });
});

describe("ProgressListRow reference", () => {
  it("shows the sale's short ID after the dates, with the full ID as its tooltip", () => {
    renderRow({ reference: { short: "1a2b3c4d", full: "1a2b3c4d-0000-4000-8000-000000000000" } });
    const id = screen.getByText("ID 1a2b3c4d");
    expect(id).toHaveAttribute("title", "1a2b3c4d-0000-4000-8000-000000000000");
    expect(id.parentElement).toHaveTextContent(
      "Watches · Opens Thu 24 Dec · In 3 days · ID 1a2b3c4d",
    );
  });

  it("draws no ID when none is given", () => {
    renderRow();
    expect(screen.queryByText(/^ID /)).toBeNull();
  });
});
