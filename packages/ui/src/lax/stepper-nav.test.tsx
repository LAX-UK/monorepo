import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { StepperContext, StepperNav } from "./stepper-nav.js";

const base = { onBack: () => {}, onNext: () => {} };

describe("StepperNav", () => {
  it("shows Back and Continue and calls the matching handler", () => {
    const onBack = vi.fn();
    const onNext = vi.fn();
    render(<StepperNav onBack={onBack} onNext={onNext} />);
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it("hides Back on the first step", () => {
    render(<StepperNav {...base} isFirst />);
    expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
    expect(screen.getByRole("button", { name: "Continue" })).toBeInTheDocument();
  });

  it("names the next step in the Continue button, lower-casing a plain word only", () => {
    const { rerender } = render(<StepperNav {...base} nextStepLabel="Details" />);
    expect(screen.getByRole("button", { name: "Continue to details" })).toBeInTheDocument();
    rerender(<StepperNav {...base} nextStepLabel="LAX Account" />);
    expect(screen.getByRole("button", { name: "Continue to LAX Account" })).toBeInTheDocument();
    rerender(<StepperNav {...base} nextStepLabel="VAT" />);
    expect(screen.getByRole("button", { name: "Continue to VAT" })).toBeInTheDocument();
  });

  it("takes a custom Back label", () => {
    render(<StepperNav {...base} backLabel="Previous" />);
    expect(screen.getByRole("button", { name: "Previous" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
  });

  it("replaces Continue with the final action", () => {
    render(<StepperNav {...base} submit={<button type="submit">Submit lot</button>} />);
    expect(screen.getByRole("button", { name: "Submit lot" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Continue" })).toBeNull();
  });

  it("shows a status line above the buttons", () => {
    render(<StepperNav {...base} status={<span>Saved · 14:30</span>} />);
    const status = screen.getByText("Saved · 14:30");
    const back = screen.getByRole("button", { name: "Back" });
    expect(status.compareDocumentPosition(back) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("while pending disables Back and makes Continue busy without running it", () => {
    const onBack = vi.fn();
    const onNext = vi.fn();
    render(<StepperNav onBack={onBack} onNext={onNext} pending />);
    const back = screen.getByRole("button", { name: "Back" });
    expect(back).toBeDisabled();
    const next = screen.getByRole("button", { name: /Continue/ });
    expect(next).toHaveAttribute("aria-busy", "true");
    fireEvent.click(back);
    fireEvent.click(next);
    expect(onBack).not.toHaveBeenCalled();
    expect(onNext).not.toHaveBeenCalled();
  });

  it("is not busy at rest", () => {
    render(<StepperNav {...base} />);
    expect(screen.getByRole("button", { name: "Continue" })).not.toHaveAttribute("aria-busy");
  });

  it("sticks to the bottom only when asked, and merges className", () => {
    const { container, rerender } = render(<StepperNav {...base} className="mt-6" />);
    expect(container.firstElementChild).toHaveClass("mt-6");
    expect(container.firstElementChild).not.toHaveClass("sticky");
    rerender(<StepperNav {...base} sticky className="mt-6" />);
    expect(container.firstElementChild).toHaveClass("sticky", "bottom-0", "mt-6");
  });

  it("makes the buttons non-submitting, so it is safe inside a form", () => {
    const onSubmit = vi.fn((event: { preventDefault: () => void }) => event.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <StepperNav {...base} />
      </form>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe("StepperContext", () => {
  it("shows the note", () => {
    render(<StepperContext>Your draft is private until you submit it</StepperContext>);
    expect(screen.getByText("Your draft is private until you submit it")).toBeInTheDocument();
  });

  it("announces a status politely, in the muted tone by default", () => {
    render(<StepperContext status="Saved · 14:30">Note</StepperContext>);
    const status = screen.getByText("Saved · 14:30");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status).toHaveClass("text-lax-subtle");
  });

  it("shows an error status in the danger colour", () => {
    render(
      <StepperContext status="Couldn't save" statusTone="error">
        Note
      </StepperContext>,
    );
    expect(screen.getByText("Couldn't save")).toHaveClass("text-lax-danger-fg");
    expect(screen.getByText("Couldn't save")).not.toHaveClass("text-lax-subtle");
  });

  it("adds no status line without one", () => {
    const { container } = render(<StepperContext>Note</StepperContext>);
    expect(container.querySelector("[aria-live]")).toBeNull();
  });

  it("merges a className after its own border", () => {
    const { container } = render(<StepperContext className="mb-4">Note</StepperContext>);
    expect(container.firstElementChild).toHaveClass("mb-4", "border-lax-line");
  });
});
