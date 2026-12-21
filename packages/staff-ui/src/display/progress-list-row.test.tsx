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

  it("has no axe violations", async () => {
    const axe = (await import("axe-core")).default;
    const { container } = renderRow({ blockers: ["x"], tags: ["On ATG"] });
    const results = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });
});
