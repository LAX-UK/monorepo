import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SectionsPageSkeleton } from "./sections-page-skeleton.js";

const cards = (root: HTMLElement) => root.querySelectorAll("[aria-hidden='true'].rounded-staff-lg");

describe("SectionsPageSkeleton", () => {
  it("shows the real title and description, marked busy, with no 'Loading…'", () => {
    const { container } = render(
      <SectionsPageSkeleton
        title="Delivery regions"
        description="Where LAX delivers."
        sections={[{ title: "Regions" }]}
      />,
    );
    expect(screen.getByRole("heading", { name: "Delivery regions" })).toBeTruthy();
    expect(screen.getByText("Where LAX delivers.")).toBeTruthy();
    expect(container.querySelector("[aria-busy='true']")).toBeTruthy();
    expect(document.body.textContent).not.toContain("Loading…");
  });

  it("draws one card per section, with its real title when given", () => {
    const { container } = render(
      <SectionsPageSkeleton
        title="Page"
        sections={[{ title: "Regions" }, { title: "Not delivered to" }, {}]}
      />,
    );
    expect(cards(container)).toHaveLength(3);
    expect(screen.getByText("Regions")).toBeTruthy();
    expect(screen.getByText("Not delivered to")).toBeTruthy();
  });

  it("draws the blocks body as a header line and one headed block per row count", () => {
    const { container } = render(
      <SectionsPageSkeleton title="Page" sections={[{ body: "blocks", rows: [4, 4, 4] }]} />,
    );
    // Three blocks of 4 two-column rows, each with a 40px picture.
    expect(container.querySelectorAll(".grid.sm\\:grid-cols-2")).toHaveLength(3);
    expect(container.querySelectorAll(".grid.sm\\:grid-cols-2 > div")).toHaveLength(12);
  });

  it("takes SectionSkeleton's own props: rows, with 3 when left out", () => {
    const { container } = render(
      <SectionsPageSkeleton
        title="Page"
        sections={[{ rows: 5, body: "table" }, { body: "table" }, { rows: 1, body: "table" }]}
      />,
    );
    const [five, three, one] = [...cards(container)];
    expect(five?.querySelectorAll(".h-11")).toHaveLength(5);
    expect(three?.querySelectorAll(".h-11")).toHaveLength(3);
    expect(one?.querySelectorAll(".h-11")).toHaveLength(1);
  });

  it("draws table, list and facts bodies as SectionSkeleton does", () => {
    const { container } = render(
      <SectionsPageSkeleton
        title="Page"
        sections={[
          { rows: 2, body: "table" },
          { rows: 2, body: "list" },
          { rows: 2, body: "facts" },
        ]}
      />,
    );
    const [table, list, facts] = [...cards(container)];
    expect(table?.querySelectorAll(".h-11")).toHaveLength(2);
    expect(list?.querySelectorAll(".size-8")).toHaveLength(2);
    expect(facts?.querySelectorAll(".\\@container > div")).toHaveLength(2);
  });

  it("passes the description, action, footnote, status and variant through", () => {
    const { container } = render(
      <SectionsPageSkeleton
        title="Page"
        sections={[
          { title: "A", description: "About A.", action: true, body: "table", footnote: "Note." },
          { title: "B", variant: "plain", status: true, body: "picker" },
        ]}
      />,
    );
    const [first, second] = [...cards(container)];
    expect(screen.getByText("About A.")).toBeTruthy();
    expect(screen.getByText("Note.")).toBeTruthy();
    expect(first?.querySelectorAll(".h-control-sm")).toHaveLength(1);
    expect(second?.className).toContain("p-4");
    expect(second?.querySelectorAll(".rounded-full, .rounded-staff-xs").length).toBeGreaterThan(0);
  });

  it("draws a description bar only for a section that has one", () => {
    const { container } = render(
      <SectionsPageSkeleton title="Page" sections={[{ description: true }, {}]} />,
    );
    const [withLine, without] = [...cards(container)];
    const header = (card?: Element) => card?.firstElementChild?.querySelectorAll(".h-3").length;
    expect(header(withLine)).toBe(1);
    expect(header(without)).toBe(0);
  });
});
