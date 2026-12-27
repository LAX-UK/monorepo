import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ToggleRow } from "./toggle-row.js";

const base = { label: "Closing soon", checked: false, onCheckedChange: () => {} };

describe("ToggleRow", () => {
  it("names the switch with its label, and clicking the label toggles it", () => {
    const onCheckedChange = vi.fn();
    render(<ToggleRow {...base} onCheckedChange={onCheckedChange} />);
    expect(screen.getByRole("switch", { name: "Closing soon" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    fireEvent.click(screen.getByText("Closing soon"));
    expect(onCheckedChange).toHaveBeenCalledWith(true);
  });

  it("reflects checked", () => {
    render(<ToggleRow {...base} checked />);
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  });

  it("describes the switch with the description", () => {
    render(<ToggleRow {...base} description="Tell me an hour before a lot closes" />);
    expect(screen.getByRole("switch")).toHaveAccessibleDescription(
      "Tell me an hour before a lot closes",
    );
  });

  it("has no description element or described-by without one", () => {
    const { container } = render(<ToggleRow {...base} />);
    expect(container.querySelector("p")).toBeNull();
    expect(screen.getByRole("switch")).not.toHaveAttribute("aria-describedby");
  });

  it("replaces the description with an announced error", () => {
    render(<ToggleRow {...base} description="Tell me" error="Couldn't save the change" />);
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't save the change");
    expect(screen.queryByText("Tell me")).toBeNull();
    expect(screen.getByRole("switch")).toHaveAccessibleDescription("Couldn't save the change");
  });

  it("treats a null error as none", () => {
    render(<ToggleRow {...base} description="Tell me" error={null} />);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("Tell me")).toBeInTheDocument();
  });

  it("marks the switch busy and shows a spinner while saving, keeping the new position", () => {
    const { container } = render(<ToggleRow {...base} checked saving />);
    expect(screen.getByRole("switch")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true");
    expect(container.querySelector("svg.animate-spin")).not.toBeNull();
  });

  it("is not busy and shows no spinner at rest", () => {
    const { container } = render(<ToggleRow {...base} />);
    expect(screen.getByRole("switch")).not.toHaveAttribute("aria-busy");
    expect(container.querySelector("svg.animate-spin")).toBeNull();
  });

  it("disables the switch and mutes the label", () => {
    const onCheckedChange = vi.fn();
    render(<ToggleRow {...base} disabled onCheckedChange={onCheckedChange} />);
    expect(screen.getByRole("switch")).toBeDisabled();
    expect(screen.getByText("Closing soon")).toHaveClass("cursor-not-allowed");
    fireEvent.click(screen.getByText("Closing soon"));
    expect(onCheckedChange).not.toHaveBeenCalled();
  });

  it("holds a locked row on, shows the reason as text and gives it to the switch", () => {
    const onCheckedChange = vi.fn();
    render(
      <ToggleRow
        {...base}
        description="Tell me"
        lockedReason="Required while you're bidding"
        onCheckedChange={onCheckedChange}
      />,
    );
    const control = screen.getByRole("switch", { name: "Closing soon" });
    expect(screen.getAllByText("Required while you're bidding").length).toBeGreaterThan(0);
    expect(control).toHaveAttribute("aria-checked", "true");
    fireEvent.click(control);
    expect(onCheckedChange).not.toHaveBeenCalled();
  });

  it("hides the locked reason line while an error is showing", () => {
    render(<ToggleRow {...base} lockedReason="Required" error="Couldn't save" />);
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.queryByText("Required", { selector: "p" })).toBeNull();
  });

  it("merges a className onto the row", () => {
    const { container } = render(<ToggleRow {...base} className="border-b" />);
    expect(container.firstElementChild).toHaveClass("border-b", "min-h-16");
    expect(container.firstElementChild).toHaveAttribute("data-toggle-row");
  });
});
