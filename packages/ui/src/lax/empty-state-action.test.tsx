import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { EmptyStateWithAction as EmptyState } from "./empty-state-action.js";

describe("EmptyState action", () => {
  const base = { illustration: "parcel", title: "Your basket is empty" } as const;

  it("is primary by default, because the empty state is the page", () => {
    render(<EmptyState {...base} action={{ label: "Browse the shop", href: "/shop" }} />);
    const link = screen.getByRole("link", { name: "Browse the shop" });
    expect(link).toHaveAttribute("href", "/shop");
    expect(link.className).toContain("bg-lax-ink");
  });

  it("is secondary in a section, where the page header holds the primary action", () => {
    render(
      <EmptyState
        {...base}
        context="section"
        action={{ label: "Browse the shop", href: "/shop" }}
      />,
    );
    const link = screen.getByRole("link", { name: "Browse the shop" });
    expect(link.className).toContain("border-lax-control-edge");
    expect(link.className).not.toContain("bg-lax-ink");
  });

  it("draws a button for an onClick action, with the same emphasis rule", () => {
    const onClick = vi.fn();
    const { rerender } = render(<EmptyState {...base} action={{ label: "Add a lot", onClick }} />);
    const button = screen.getByRole("button", { name: "Add a lot" });
    expect(button.className).toContain("bg-lax-ink");
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
    rerender(<EmptyState {...base} context="section" action={{ label: "Add a lot", onClick }} />);
    expect(screen.getByRole("button", { name: "Add a lot" }).className).not.toContain("bg-lax-ink");
  });

  it("uses the app's link component for navigation", () => {
    const Link = ({ href, children, ...rest }: React.ComponentProps<"a">) => (
      <a href={href} data-app-link="" {...rest}>
        {children}
      </a>
    );
    render(<EmptyState {...base} action={{ label: "Browse", href: "/shop", Link }} />);
    expect(screen.getByRole("link", { name: "Browse" })).toHaveAttribute("data-app-link");
  });

  it("leaves a caller's own actions untouched and draws no action row for neither", () => {
    const { container, rerender } = render(
      <EmptyState {...base} actions={<a href="/x">Custom</a>} />,
    );
    expect(screen.getByRole("link", { name: "Custom" }).className).toBe("");
    rerender(<EmptyState {...base} />);
    expect(container.querySelector("a, button")).toBeNull();
  });
});
