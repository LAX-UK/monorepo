import { PlainLink } from "@auction/ui/lax";
import { TooltipProvider } from "@auction/ui/lax/tooltip-primitives";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { listRecordPager } from "../data/list-record.js";
import { ListRecordPager } from "./list-record-pager.js";
import { StaffShortcutsProvider } from "./shortcuts.js";

function renderPager(currentId: string) {
  const navigate = vi.fn();
  const pager = listRecordPager(["a", "b", "c"], currentId, (id) => `/lots/${id}`, "q=rain");
  if (!pager) throw new Error("expected a pager");
  const { container } = render(
    <TooltipProvider>
      <StaffShortcutsProvider helpShortcut={false}>
        <ListRecordPager pager={pager} noun="lot" Link={PlainLink} navigate={navigate} />
      </StaffShortcutsProvider>
    </TooltipProvider>,
  );
  return { navigate, container };
}

describe("ListRecordPager", () => {
  it("says where the record sits and keeps the list on its neighbours", () => {
    renderPager("b");
    expect(screen.getByText("of 3", { exact: false })).toHaveTextContent("2 of 3");
    expect(screen.getByRole("link", { name: "Previous lot" })).toHaveAttribute(
      "href",
      "/lots/a?list=q%3Drain",
    );
    expect(screen.getByRole("link", { name: "Next lot" })).toHaveAttribute(
      "href",
      "/lots/c?list=q%3Drain",
    );
  });

  it("opens the next record with J", () => {
    const { navigate } = renderPager("b");
    fireEvent.keyDown(document.body, { key: "j" });
    expect(navigate).toHaveBeenCalledWith("/lots/c?list=q%3Drain");
  });

  it("disables the way past the end instead of wrapping", () => {
    renderPager("c");
    expect(screen.getByRole("button", { name: "Next lot" })).toBeDisabled();
  });

  it("has no axe violations", async () => {
    const { container } = renderPager("b");
    const axe = (await import("axe-core")).default;
    const results = await axe.run(container, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
      rules: { "color-contrast": { enabled: false } },
    });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
