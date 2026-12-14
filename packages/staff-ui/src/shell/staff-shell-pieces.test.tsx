import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { StaffBreadcrumbs } from "./breadcrumbs.js";
import { NavCountDot, NavCountPill, navCountText } from "./nav-count.js";
import { StaffMark } from "./staff-mark.js";
import { applyStaffTheme, parseStaffTheme, staffThemeHtmlAttributes } from "./theme.js";

const Link = ({
  href,
  children,
  className,
}: { href: string; children?: React.ReactNode; className?: string }) => (
  <a href={href} className={className}>
    {children}
  </a>
);

describe("StaffBreadcrumbs", () => {
  it("renders nothing for an empty trail", () => {
    const { container } = render(<StaffBreadcrumbs items={[]} Link={Link} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("links the parents and marks the last item as the current page", () => {
    render(
      <StaffBreadcrumbs
        Link={Link}
        items={[
          { label: "Clients", href: "/clients" },
          { label: "Northbank Gallery", href: "/clients/1" },
          { label: "Invoices" },
        ]}
      />,
    );
    expect(screen.getByRole("link", { name: "Clients" })).toHaveAttribute("href", "/clients");
    expect(screen.getByRole("link", { name: "Northbank Gallery" })).toBeInTheDocument();
    const current = screen.getByText("Invoices");
    expect(current).toHaveAttribute("aria-current", "page");
    expect(screen.queryByRole("link", { name: "Invoices" })).toBeNull();
  });

  it("does not link the last item even when it has an href", () => {
    render(
      <StaffBreadcrumbs
        Link={Link}
        items={[
          { label: "Home", href: "/" },
          { label: "Here", href: "/here" },
        ]}
      />,
    );
    expect(screen.queryByRole("link", { name: "Here" })).toBeNull();
  });
});

describe("nav count", () => {
  it("says waiting, or overdue for the danger tone, so colour is never the only signal", () => {
    expect(navCountText(4, "attention")).toBe("4 waiting");
    expect(navCountText(4, "neutral")).toBe("4 waiting");
    expect(navCountText(2, "danger")).toBe("2 overdue");
  });

  it("formats the pill count and carries its tone", () => {
    const { container } = render(<NavCountPill value={1284} tone="warning" />);
    const pill = container.querySelector("[data-tone]");
    expect(pill).toHaveAttribute("data-tone", "warning");
    expect(pill).toHaveTextContent("1,284");
    expect(pill).toHaveAttribute("aria-hidden", "true");
  });

  it("draws the collapsed rail's dot per tone", () => {
    const { container } = render(<NavCountDot tone="danger" />);
    expect(container.querySelector("[data-tone='danger']")).not.toBeNull();
  });
});

describe("StaffMark", () => {
  it("draws each tool's own mark, decorative, at the height asked", () => {
    const { rerender } = render(<StaffMark mark="lax" height={20} />);
    const lax = screen.getByTestId("staff-mark");
    expect(lax).toHaveAttribute("data-mark", "lax");
    expect(lax).toHaveAttribute("aria-hidden", "true");
    expect(lax).toHaveAttribute("height", "20");
    rerender(<StaffMark mark="bid" height={20} />);
    expect(screen.getByTestId("staff-mark")).toHaveAttribute("data-mark", "bid");
  });
});

describe("staff theme", () => {
  // applyStaffTheme writes to the document and a cookie; leave neither behind for other tests.
  afterEach(() => {
    document.documentElement.classList.remove("dark");
    document.documentElement.removeAttribute("data-staff-theme");
    document.cookie = "lax_staff_theme=; Max-Age=0; path=/";
  });

  it("accepts the three themes and falls back to system", () => {
    expect(parseStaffTheme("light")).toBe("light");
    expect(parseStaffTheme("dark")).toBe("dark");
    expect(parseStaffTheme("system")).toBe("system");
    expect(parseStaffTheme("sepia")).toBe("system");
    expect(parseStaffTheme(undefined)).toBe("system");
    expect(parseStaffTheme(null)).toBe("system");
  });

  it("gives the html element the dark class only for dark", () => {
    expect(staffThemeHtmlAttributes("dark")).toEqual({
      className: "dark",
      "data-staff-theme": "dark",
    });
    expect(staffThemeHtmlAttributes("light").className).toBeUndefined();
    expect(staffThemeHtmlAttributes("system")["data-staff-theme"]).toBe("system");
  });

  it("applies a theme to the document and remembers it", () => {
    applyStaffTheme("dark");
    expect(document.documentElement).toHaveClass("dark");
    expect(document.documentElement.dataset.staffTheme).toBe("dark");
    expect(document.cookie).toContain("lax_staff_theme=dark");
    applyStaffTheme("light");
    expect(document.documentElement).not.toHaveClass("dark");
  });
});
