import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SectionSkeleton } from "./states.js";

describe("SectionSkeleton", () => {
  it("draws the header action and description only when the real card has them", () => {
    const bare = render(<SectionSkeleton rows={2} />).container;
    const full = render(<SectionSkeleton rows={2} description action />).container;
    const headerBlocks = (root: HTMLElement) =>
      root.firstElementChild?.firstElementChild?.querySelectorAll("*").length ?? 0;
    expect(headerBlocks(full)).toBeGreaterThan(headerBlocks(bare));
  });

  it("is hidden from screen readers, with one row per fact or table row", () => {
    const facts = render(<SectionSkeleton rows={5} />).container.firstElementChild;
    expect(facts?.getAttribute("aria-hidden")).toBe("true");
    expect(facts?.querySelectorAll(".\\@container > div")).toHaveLength(5);
    const table = render(<SectionSkeleton rows={4} body="table" />).container.firstElementChild;
    // The heading row, then the rows.
    expect(table?.querySelectorAll(".h-11")).toHaveLength(4);
    expect(table?.querySelectorAll(".h-9")).toHaveLength(1);
  });

  it("shows the real title as text, and draws list rows with a picture each", () => {
    const { container } = render(<SectionSkeleton rows={3} body="list" title="Featured prints" />);
    expect(container.textContent).toContain("Featured prints");
    expect(container.querySelectorAll(".size-8")).toHaveLength(3);
  });

  it("keeps its defaults: 3 facts, a divided header, no new parts", () => {
    const { container } = render(<SectionSkeleton />);
    const card = container.firstElementChild;
    expect(card?.querySelectorAll(".\\@container > div")).toHaveLength(3);
    expect(card?.className).not.toContain("p-4");
    expect(card?.firstElementChild?.className).toContain("border-b");
    expect(card?.querySelector("ol, .h-35, .hidden")).toBeNull();
  });

  it("draws a table's stacked rows only with stackBelowMd", () => {
    const plainTable = render(<SectionSkeleton rows={2} body="table" />).container;
    expect(plainTable.querySelectorAll(".md\\:hidden")).toHaveLength(0);
    expect(plainTable.querySelectorAll(".h-11.flex")).toHaveLength(2);
    const stacked = render(<SectionSkeleton rows={2} body="table" stackBelowMd />).container;
    expect(stacked.querySelectorAll(".md\\:hidden")).toHaveLength(2);
    expect(stacked.querySelectorAll(".h-11.hidden")).toHaveLength(2);
  });

  it("draws a table footnote as a bar, or as the page's text", () => {
    const bar = render(<SectionSkeleton body="table" footnote />).container;
    expect(bar.querySelectorAll(".border-t")).toHaveLength(1);
    const text = render(<SectionSkeleton body="table" footnote="Quoted." />).container;
    expect(text.textContent).toContain("Quoted.");
    expect(
      render(<SectionSkeleton body="table" />).container.querySelector(".border-t"),
    ).toBeNull();
  });

  it("draws a description given as text, with the real wrap", () => {
    const { container } = render(<SectionSkeleton description="Where it goes." />);
    expect(container.textContent).toContain("Where it goes.");
  });

  it("plain variant: bordered card with padding, no header divider, status chip", () => {
    const { container } = render(
      <SectionSkeleton variant="plain" title="Cover image" status description body="picker" />,
    );
    const card = container.firstElementChild;
    expect(card?.className).toContain("p-4");
    expect(card?.className).toContain("sm:p-6");
    expect(card?.querySelector(".border-b")).toBeNull();
    expect(card?.textContent).toContain("Cover image");
    expect(card?.querySelectorAll(".h-5.w-16")).toHaveLength(1);
  });

  it("picker body: a combobox bar beside a dashed drop zone", () => {
    const { container } = render(<SectionSkeleton body="picker" variant="plain" />);
    expect(container.querySelectorAll(".border-dashed")).toHaveLength(1);
    expect(container.querySelector(".sm\\:grid-cols-2")).toBeTruthy();
    expect(container.querySelectorAll(".h-control-md")).toHaveLength(1);
  });

  it("orderedList body: bordered rows with handle, number, picture, lines and three actions", () => {
    const { container } = render(
      <SectionSkeleton body="orderedList" variant="plain" rows={[3, 3, 2]} footer />,
    );
    const rows = container.querySelectorAll("ol > li");
    expect(rows).toHaveLength(3);
    // A 3-line row has a picture; a 2-line row has none.
    expect(rows[0]?.querySelectorAll(".h-8\\.5")).toHaveLength(1);
    expect(rows[2]?.querySelectorAll(".h-8\\.5")).toHaveLength(0);
    // Handle, number and three action icons.
    expect(rows[0]?.querySelectorAll(".size-8")).toHaveLength(4);
    // The add-control bar and the button.
    expect(container.querySelectorAll(".h-control-md")).toHaveLength(2);
  });

  it("orderedList body: no footer unless asked", () => {
    const { container } = render(<SectionSkeleton body="orderedList" variant="plain" />);
    expect(container.querySelectorAll(".h-control-md")).toHaveLength(0);
  });
});
