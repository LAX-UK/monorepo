import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BusyButton } from "./busy-button.js";

describe("BusyButton", () => {
  it("shows the busy mark and says it is busy", () => {
    render(<BusyButton busy>Switch</BusyButton>);
    const button = screen.getByRole("button", { name: "Switch" });
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button).toHaveAttribute("data-busy");
    expect(button.querySelector("[data-lax-busy-mark]")).not.toBeNull();
  });

  it("keeps its onClick, unlike loading", () => {
    const onClick = vi.fn();
    render(
      <BusyButton busy onClick={onClick}>
        Switch
      </BusyButton>,
    );
    fireEvent.click(screen.getByRole("button"));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("keeps the caller's icon when not busy and is not busy by default", () => {
    render(<BusyButton icon={<i data-testid="icon" />}>Save</BusyButton>);
    const button = screen.getByRole("button");
    expect(button).not.toHaveAttribute("aria-busy");
    expect(screen.getByTestId("icon")).toBeTruthy();
    expect(button.querySelector("[data-lax-busy-mark]")).toBeNull();
  });

  it("passes the ref and Button props through", () => {
    const ref = { current: null as HTMLButtonElement | null };
    render(
      <BusyButton ref={ref} busy variant="primary" disabled>
        Save
      </BusyButton>,
    );
    expect(ref.current).toBe(screen.getByRole("button"));
    expect(ref.current).toBeDisabled();
  });

  it("lets busy win over a caller aria-busy", () => {
    render(
      <BusyButton busy aria-busy={false}>
        Switch
      </BusyButton>,
    );
    expect(screen.getByRole("button")).toHaveAttribute("aria-busy", "true");
  });
});
