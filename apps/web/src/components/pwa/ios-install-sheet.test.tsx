// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { IosInstallSheet } from "./ios-install-sheet";

describe("IosInstallSheet", () => {
  it("is a dialog with the home screen steps and closes from Got it", () => {
    const onOpenChange = vi.fn();
    render(<IosInstallSheet open onOpenChange={onOpenChange} />);
    expect(screen.getByRole("dialog", { name: "Add LAX to your home screen" })).toBeInTheDocument();
    expect(
      screen.getByText(
        "On iPhone and iPad, browser push alerts only work when you open LAX from your home screen.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("renders nothing while closed", () => {
    render(<IosInstallSheet open={false} onOpenChange={() => {}} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
