import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Notice } from "./notice.js";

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

describe("Notice banner", () => {
  it("is a solid full-width bar with no radius or edge", () => {
    render(<Notice variant="banner" tone="warning" title="Viewing as Ada" />);
    const bar = screen.getByRole("status");
    expect(bar).toHaveAttribute("data-variant", "banner");
    expect(bar.className).toContain("w-full");
    expect(bar.className).toContain("bg-lax-ink");
    expect(bar.className).not.toContain("rounded-lax-card");
    expect(bar.className).not.toContain("border");
  });

  it("uses the red solid for a block, with its own on-colour", () => {
    render(<Notice variant="banner" tone="danger" alert title="Suspended" />);
    const bar = screen.getByRole("alert");
    expect(bar.className).toContain("bg-lax-danger-solid");
    expect(bar.className).toContain("text-lax-on-danger");
  });

  it("keeps the card by default", () => {
    render(<Notice title="Saved" />);
    expect(screen.getByRole("status")).toHaveAttribute("data-variant", "card");
  });
});
