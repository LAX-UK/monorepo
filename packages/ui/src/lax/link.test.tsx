import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PlainLink } from "./link.js";

describe("PlainLink", () => {
  it("renders an anchor with its href and children", () => {
    render(<PlainLink href="/lots">All lots</PlainLink>);
    expect(screen.getByRole("link", { name: "All lots" })).toHaveAttribute("href", "/lots");
  });

  it("passes aria-current, aria-label and className through", () => {
    render(
      <PlainLink href="/a" aria-current="page" aria-label="Home page" className="font-bold">
        Home
      </PlainLink>,
    );
    const link = screen.getByRole("link", { name: "Home page" });
    expect(link).toHaveAttribute("aria-current", "page");
    expect(link).toHaveClass("font-bold");
  });

  it("calls onClick", () => {
    const onClick = vi.fn((event: { preventDefault: () => void }) => event.preventDefault());
    render(
      <PlainLink href="/a" onClick={onClick}>
        Go
      </PlainLink>,
    );
    fireEvent.click(screen.getByRole("link"));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("keeps the router-only prefetch prop off the DOM", () => {
    render(
      <PlainLink href="/a" prefetch={false}>
        Go
      </PlainLink>,
    );
    expect(screen.getByRole("link")).not.toHaveAttribute("prefetch");
  });
});
