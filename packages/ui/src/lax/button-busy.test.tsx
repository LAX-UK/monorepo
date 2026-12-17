import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Button } from "./button.js";

describe("Button busy", () => {
  it("shows the busy mark and says it is busy", () => {
    render(<Button busy>Switch</Button>);
    const button = screen.getByRole("button", { name: "Switch" });
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button).toHaveAttribute("data-busy");
    expect(button.querySelector("[data-lax-busy-mark]")).not.toBeNull();
  });

  it("keeps its onClick, unlike loading", () => {
    const onClick = vi.fn();
    render(
      <Button busy onClick={onClick}>
        Switch
      </Button>,
    );
    fireEvent.click(screen.getByRole("button"));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("loading still swallows the press and shows the same mark", () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Save
      </Button>,
    );
    const button = screen.getByRole("button");
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
    expect(button.querySelector("[data-lax-busy-mark]")).not.toBeNull();
    expect(button).not.toHaveAttribute("data-busy");
  });

  it("is not busy by default", () => {
    render(<Button>Save</Button>);
    expect(screen.getByRole("button")).not.toHaveAttribute("aria-busy");
  });
});
