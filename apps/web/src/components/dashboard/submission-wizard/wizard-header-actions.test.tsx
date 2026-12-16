import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { WizardHeaderActions } from "./wizard-header-actions";

describe("WizardHeaderActions", () => {
  it("offers the finish-later action on a wide screen", () => {
    const onFinishLater = vi.fn();
    render(
      <WizardHeaderActions
        isSubmitting={false}
        onFinishLater={onFinishLater}
        onLeaveWithoutSaving={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByTestId("wizard-finish-later"));
    expect(onFinishLater).toHaveBeenCalledOnce();
  });

  it("opens a titled sheet of more actions, and closes it when one is chosen", () => {
    const onLeave = vi.fn();
    render(
      <WizardHeaderActions
        isSubmitting={false}
        onFinishLater={vi.fn()}
        onLeaveWithoutSaving={onLeave}
      />,
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    expect(screen.getByRole("dialog", { name: "More actions" })).toBeTruthy();
    fireEvent.click(screen.getByTestId("wizard-leave-without-saving"));
    expect(onLeave).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
