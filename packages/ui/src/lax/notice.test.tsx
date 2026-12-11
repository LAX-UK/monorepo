import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Notice } from "./notice-dismissible.js";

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

describe("Notice dismissible", () => {
  it("has no close button unless dismissible", () => {
    render(<Notice title="Saved" />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("closes on click, hides itself and tells the caller once", async () => {
    const onDismiss = vi.fn();
    render(<Notice dismissible onDismiss={onDismiss} title="Tip" />);
    const close = await screen.findByRole("button", { name: "Dismiss" });
    expect(close.className).toContain("size-lax-control-lg");
    fireEvent.click(close);
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("is a native button in the tab order, so Enter and Space close it", async () => {
    render(<Notice dismissible title="Tip" />);
    const close = await screen.findByRole("button", { name: "Dismiss" });
    expect(close.tagName).toBe("BUTTON");
    expect(close).toHaveAttribute("type", "button");
    close.focus();
    expect(close).toHaveFocus();
    expect(close.tabIndex).toBe(0);
  });

  it("moves focus to the next control instead of dropping it on the page", async () => {
    render(
      <>
        <button type="button">Before</button>
        <Notice dismissible title="Tip" actions={<button type="button">Learn more</button>} />
        <button type="button">After</button>
      </>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Dismiss" }));
    expect(screen.getByRole("button", { name: "After" })).toHaveFocus();
  });

  it("names the close button as asked", async () => {
    render(<Notice dismissible dismissLabel="Hide this tip" title="Tip" />);
    expect(await screen.findByRole("button", { name: "Hide this tip" })).toBeInTheDocument();
  });

  it("keeps its announcement role, and shows the notice at once while the button loads", async () => {
    render(<Notice dismissible alert tone="danger" title="Failed" />);
    expect(screen.getByRole("alert")).toHaveAccessibleName("Failed");
    expect(await screen.findByRole("button", { name: "Dismiss" })).toBeInTheDocument();
  });
});
