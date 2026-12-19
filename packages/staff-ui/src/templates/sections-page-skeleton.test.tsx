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

  it("takes the row count of each section, 3 when left out", () => {
    const { container } = render(
      <SectionsPageSkeleton title="Page" sections={[{ rows: 5 }, {}, { rows: 1, body: "rows" }]} />,
    );
    const [five, three, one] = [...cards(container)];
    expect(five?.querySelectorAll(".h-11")).toHaveLength(5);
    expect(three?.querySelectorAll(".h-11")).toHaveLength(3);
    expect(one?.querySelectorAll(".h-11")).toHaveLength(1);
  });

  it("draws rows as table rows, list as picture rows and form as label-and-value rows", () => {
    const { container } = render(
      <SectionsPageSkeleton
        title="Page"
        sections={[
          { rows: 2, body: "rows" },
          { rows: 2, body: "list" },
          { rows: 2, body: "form" },
        ]}
      />,
    );
    const [table, list, form] = [...cards(container)];
    expect(table?.querySelectorAll(".h-11")).toHaveLength(2);
    expect(list?.querySelectorAll(".size-8")).toHaveLength(2);
    expect(list?.querySelectorAll(".h-11")).toHaveLength(0);
    expect(form?.querySelectorAll(".\\@container > div")).toHaveLength(2);
  });

  it("draws a description line only for a section that has one", () => {
    const { container } = render(
      <SectionsPageSkeleton title="Page" sections={[{ description: true }, {}]} />,
    );
    const [withLine, without] = [...cards(container)];
    const header = (card?: Element) => card?.firstElementChild?.querySelectorAll(".h-3").length;
    expect(header(withLine)).toBe(1);
    expect(header(without)).toBe(0);
  });
});
