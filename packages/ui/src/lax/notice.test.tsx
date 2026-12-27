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

  it("renders an inverse tone on the call-to-action tokens, announced as a status", () => {
    render(
      <Notice
        tone="inverse"
        title="You're almost ready"
        actions={<a href="/account/profile">Finish profile</a>}
      >
        Add your details to enquire.
      </Notice>,
    );
    const notice = screen.getByRole("status");
    expect(notice).toHaveAttribute("data-tone", "inverse");
    expect(notice.className).toContain("lax-notice-inverse");
    expect(notice.className).toContain("rounded-lax-card");
    expect(notice).toHaveAccessibleName("You're almost ready");
    expect(screen.getByRole("link", { name: "Finish profile" })).toHaveAttribute(
      "href",
      "/account/profile",
    );
    // The icon is decorative and takes the text colour (no tone colour of its own).
    const icon = notice.querySelector("svg");
    expect(icon).toHaveAttribute("aria-hidden", "true");
    expect(icon?.getAttribute("class")).not.toContain("lax-info-dot");
  });

  it("keeps the inverse surface the same in the client workspace and honours alert and quiet", () => {
    const { rerender } = render(
      <div data-lax-density="client">
        <Notice tone="inverse" alert title="Heads up" />
      </div>,
    );
    expect(screen.getByRole("alert").className).toContain("lax-notice-inverse");
    rerender(
      <div data-lax-density="client">
        <Notice tone="inverse" quiet title="Heads up" />
      </div>,
    );
    expect(screen.getByRole("note").className).toContain("lax-notice-inverse");
  });
});
