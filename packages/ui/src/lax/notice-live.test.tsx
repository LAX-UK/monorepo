import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Notice, NoticeLive } from "./notice-live.js";

describe("NoticeLive", () => {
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

  it("announces assertively when asked", () => {
    render(<NoticeLive assertive />);
    expect(screen.getByRole("alert")).toHaveAttribute("aria-live", "assertive");
  });

  it("has a neutral tone that keeps the colourless surface", () => {
    render(<Notice tone="neutral" title="Confirmed" />);
    expect(screen.getByRole("status").getAttribute("data-tone")).toBe("neutral");
  });

  it("is a status by default and an alert when asked", () => {
    const { rerender } = render(<Notice title="Saved" />);
    expect(screen.getByRole("status")).toHaveTextContent("Saved");
    rerender(<Notice tone="danger" alert title="Failed" />);
    expect(screen.getByRole("alert")).toHaveTextContent("Failed");
  });
});

describe("NoticeLive reserveSpace", () => {
  it("hides an empty region by default", () => {
    render(<NoticeLive />);
    expect(screen.getByRole("status").className).toContain("empty:hidden");
  });

  it("keeps one line of height while empty when asked, and stays mounted", () => {
    render(<NoticeLive reserveSpace />);
    const live = screen.getByRole("status");
    expect(live.className).toContain("empty:min-h-[1lh]");
    expect(live.className).not.toContain("empty:hidden");
    expect(live).toBeEmptyDOMElement();
  });
});
