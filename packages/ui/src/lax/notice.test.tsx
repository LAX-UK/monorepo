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

  describe("actionsPlacement", () => {
    const actions = <button type="button">Contact</button>;

    it("puts the actions beside the text from the sm width by default", () => {
      render(
        <Notice title="Heads up" actions={actions}>
          Detail.
        </Notice>,
      );
      const notice = screen.getByRole("status");
      expect(notice.className).toContain("sm:flex-row");
      expect(screen.getByRole("button").parentElement?.className).toContain("sm:pl-0");
    });

    it("keeps the actions below the text, under the icon's indent, at every width", () => {
      render(
        <Notice title="Heads up" actions={actions} actionsPlacement="below">
          Detail.
        </Notice>,
      );
      const notice = screen.getByRole("status");
      expect(notice.className).toContain("flex-col");
      expect(notice.className).not.toContain("sm:flex-row");
      const group = screen.getByRole("button").parentElement;
      expect(group).toHaveAttribute("data-actions-placement", "below");
      expect(group?.className).toContain("pl-6");
      expect(group?.className).not.toContain("sm:pl-0");
    });
  });
});
