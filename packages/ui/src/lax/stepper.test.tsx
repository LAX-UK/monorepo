import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { axeViolations } from "../test/axe.js";
import { Stepper, StepperContext, StepperNav, StepperProgress } from "./index.js";

const steps = [
  { id: "a", label: "Details" },
  { id: "b", label: "Photos", hint: "~2 min" },
  { id: "c", label: "Review" },
];

describe("Stepper", () => {
  it("marks the current step and the finished ones", () => {
    render(<Stepper steps={steps} currentIndex={1} />);
    expect(screen.getByRole("navigation", { name: "Steps" })).toBeInTheDocument();
    expect(screen.getByText("Photos").closest("[aria-current]")).toHaveAttribute(
      "aria-current",
      "step",
    );
    expect(screen.getByText("Details")).toBeInTheDocument();
    expect(screen.getByText("(completed)")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
  });

  it("takes completion from completedStepIds when given", () => {
    render(<Stepper steps={steps} currentIndex={0} completedStepIds={["c"]} />);
    expect(screen.getAllByText("(completed)")).toHaveLength(1);
  });

  it("makes reachable steps buttons and blocks the rest", () => {
    const onStepClick = vi.fn();
    render(
      <Stepper steps={steps} currentIndex={1} maxReachableIndex={1} onStepClick={onStepClick} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Details/ }));
    expect(onStepClick).toHaveBeenCalledWith(0);
    fireEvent.click(screen.getByRole("button", { name: /Review/ }));
    expect(onStepClick).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: /Review/ })).toHaveAttribute("aria-disabled", "true");
  });

  it("blocks every jump while navigation is disabled", () => {
    const onStepClick = vi.fn();
    render(<Stepper steps={steps} currentIndex={2} navigationDisabled onStepClick={onStepClick} />);
    fireEvent.click(screen.getByRole("button", { name: /Details/ }));
    expect(onStepClick).not.toHaveBeenCalled();
  });

  it("has no axe violations", async () => {
    const { container } = render(<Stepper steps={steps} currentIndex={1} onStepClick={() => {}} />);
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe("StepperProgress", () => {
  it("says where the person is, with the hint and what is next", () => {
    render(
      <StepperProgress steps={steps} currentIndex={1} showUpNext actions={<a href="#x">Save</a>} />,
    );
    expect(screen.getByText("Step 2 of 3 · Photos · ~2 min")).toBeInTheDocument();
    expect(screen.getByText("Up next: Review")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Save" })).toBeInTheDocument();
  });

  it("has no Up next on the last step", () => {
    render(<StepperProgress steps={steps} currentIndex={2} showUpNext />);
    expect(screen.queryByText(/Up next/)).toBeNull();
  });
});

describe("StepperNav", () => {
  it("names the next step in sentence case and hides Back on the first step", () => {
    const onNext = vi.fn();
    render(<StepperNav isFirst onBack={() => {}} onNext={onNext} nextStepLabel="Photos" />);
    expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Continue to photos" }));
    expect(onNext).toHaveBeenCalled();
  });

  it("keeps capitals in an acronym and swaps Continue for the submit action", () => {
    const { rerender } = render(
      <StepperNav onBack={() => {}} onNext={() => {}} nextStepLabel="VAT details" />,
    );
    expect(screen.getByRole("button", { name: "Continue to VAT details" })).toBeInTheDocument();
    rerender(
      <StepperNav
        onBack={() => {}}
        onNext={() => {}}
        submit={<button type="submit">Submit</button>}
      />,
    );
    expect(screen.queryByRole("button", { name: "Continue" })).toBeNull();
    expect(screen.getByRole("button", { name: "Submit" })).toBeInTheDocument();
  });
});

describe("StepperContext", () => {
  it("shows the note and a polite status", () => {
    render(<StepperContext status="Saved · 14:30">Private draft</StepperContext>);
    expect(screen.getByText("Private draft")).toBeInTheDocument();
    expect(screen.getByText("Saved · 14:30")).toHaveAttribute("aria-live", "polite");
  });
});
