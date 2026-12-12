import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Notice, NoticeLive } from "./notice.js";

describe("Notice", () => {
  it("announces politely by default and immediately as an alert", () => {
    const { rerender } = render(<Notice title="Saved">Nothing else to do.</Notice>);
    expect(screen.getByRole("status")).toHaveTextContent("Saved");
    rerender(
      <Notice tone="danger" alert title="Failed">
        Try again.
      </Notice>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Failed");
  });

  it("keeps the live wrapper mounted while the notice inside has no role of its own", () => {
    const { rerender } = render(<NoticeLive />);
    const live = screen.getByRole("status");
    expect(live).toBeEmptyDOMElement();
    rerender(
      <NoticeLive>
        <Notice inLiveRegion tone="success" title="Saved" />
      </NoticeLive>,
    );
    expect(screen.getByRole("status")).toBe(live);
    expect(live).toHaveTextContent("Saved");
    expect(live.querySelector("[role]")).toBeNull();
  });

  it("has a neutral tone that keeps the colourless surface", () => {
    render(<Notice tone="neutral" title="Confirmed" />);
    expect(screen.getByRole("status").getAttribute("data-tone")).toBe("neutral");
  });

  it("is a note, not a live region, when quiet", () => {
    render(
      <Notice title="Buyers will read" quiet>
        Storage is free for 14 days.
      </Notice>,
    );
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByRole("note", { name: "Buyers will read" })).toBeTruthy();
  });

  it("renders a success tone with the success tokens", () => {
    render(
      <Notice tone="success" title="Checked in">
        Ada Lovelace
      </Notice>,
    );
    const notice = screen.getByRole("status");
    expect(notice.className).toContain("bg-lax-success-bg");
    expect(notice).toHaveTextContent("Ada Lovelace");
  });

  it("is named by its title", () => {
    render(
      <Notice alert tone="warning" title="Verification required">
        Complete verification before bidding.
      </Notice>,
    );
    expect(screen.getByRole("alert")).toHaveAccessibleName("Verification required");
  });

  it("renders its title as the heading asked for and still names the notice", () => {
    render(
      <Notice titleAs="h2" title="Heads a section">
        Detail.
      </Notice>,
    );
    expect(screen.getByRole("heading", { level: 2, name: "Heads a section" })).toBeVisible();
    expect(screen.getByRole("status")).toHaveAccessibleName("Heads a section");
  });
});
