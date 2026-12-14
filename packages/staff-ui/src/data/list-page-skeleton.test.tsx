import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ListPageSkeleton, NeutralPageSkeleton } from "./list-page-skeleton.js";

describe("loading skeletons", () => {
  it("ListPageSkeleton shows the real title it is given, never 'Loading…'", () => {
    render(<ListPageSkeleton title="Orders" columns={["Order", "Status"]} />);
    expect(screen.getByRole("heading", { name: "Orders" })).toBeTruthy();
    expect(document.body.textContent).not.toContain("Loading…");
  });

  it("NeutralPageSkeleton has no heading and no title text", () => {
    render(<NeutralPageSkeleton />);
    expect(screen.queryByRole("heading")).toBeNull();
    expect(document.body.textContent).not.toContain("Loading…");
    expect(document.querySelector("[aria-busy='true']")).toBeTruthy();
  });
});
