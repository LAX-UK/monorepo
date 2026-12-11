import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DismissibleNotice } from "./dismissible-notice.js";

const dismissButton = (name = "Dismiss") => screen.getByRole("button", { name });

describe("DismissibleNotice", () => {
  it("closes on click, hides itself and tells the caller once", () => {
    const onDismiss = vi.fn();
    render(<DismissibleNotice onDismiss={onDismiss} title="Tip" />);
    fireEvent.click(dismissButton());
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("is the kit's round 44px close, a native button in the tab order", () => {
    render(<DismissibleNotice title="Tip" />);
    const close = dismissButton();
    expect(close.tagName).toBe("BUTTON");
    expect(close).toHaveAttribute("type", "button");
    expect(close.className).toContain("size-lax-control-lg");
    expect(close.className).toContain("rounded-full");
    expect(close.className).toContain("end-1.5");
    close.focus();
    expect(close).toHaveFocus();
    expect(close.tabIndex).toBe(0);
  });

  it("names the close button as asked and keeps the notice's role and name", () => {
    render(<DismissibleNotice alert tone="danger" dismissLabel="Hide this tip" title="Failed" />);
    expect(screen.getByRole("alert")).toHaveAccessibleName("Failed");
    expect(dismissButton("Hide this tip")).toBeInTheDocument();
  });

  it("puts className on the wrapper, which the notice fills", () => {
    const { container } = render(<DismissibleNotice className="max-w-md" title="Tip" />);
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper).toHaveClass("max-w-md");
    expect(screen.getByRole("status")).toHaveClass("w-full");
    expect(wrapper).toContainElement(dismissButton());
  });

  it("moves focus to the next control instead of dropping it on the page", () => {
    render(
      <>
        <button type="button">Before</button>
        <DismissibleNotice title="Tip" actions={<button type="button">Learn more</button>} />
        <button type="button">After</button>
      </>,
    );
    fireEvent.click(dismissButton());
    expect(screen.getByRole("button", { name: "After" })).toHaveFocus();
  });

  it("skips a next control that is hidden, inert or aria-hidden", () => {
    render(
      <>
        <DismissibleNotice title="Tip" />
        <button type="button" hidden>
          Hidden
        </button>
        <div inert>
          <button type="button">Inert</button>
        </div>
        <div aria-hidden="true">
          <button type="button">Aria hidden</button>
        </div>
        <button type="button" style={{ display: "none" }}>
          Not displayed
        </button>
        <button type="button">Reachable</button>
      </>,
    );
    fireEvent.click(dismissButton());
    expect(screen.getByRole("button", { name: "Reachable" })).toHaveFocus();
  });

  it("falls back to the control before it when there is none after", () => {
    render(
      <>
        <button type="button">Before</button>
        <DismissibleNotice title="Tip" />
      </>,
    );
    fireEvent.click(dismissButton());
    expect(screen.getByRole("button", { name: "Before" })).toHaveFocus();
  });

  it("falls back to the parent when the page has no other control", () => {
    render(
      <section data-testid="host">
        <DismissibleNotice title="Tip" />
      </section>,
    );
    fireEvent.click(dismissButton());
    const host = screen.getByTestId("host");
    expect(host).toHaveFocus();
    expect(host).toHaveAttribute("tabindex", "-1");
  });

  it("shows again for a new key, with the dismissed state reset", () => {
    const { rerender } = render(<DismissibleNotice key="a" title="First" />);
    fireEvent.click(dismissButton());
    expect(screen.queryByText("First")).toBeNull();
    rerender(<DismissibleNotice key="b" title="Second" />);
    expect(screen.getByText("Second")).toBeInTheDocument();
    expect(dismissButton()).toBeInTheDocument();
  });
});
