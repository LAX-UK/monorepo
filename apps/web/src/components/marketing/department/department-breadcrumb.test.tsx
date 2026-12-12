import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DepartmentBreadcrumb } from "./department-breadcrumb";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

afterEach(cleanup);

describe("DepartmentBreadcrumb", () => {
  it("names Home and marks the department as the current page", () => {
    render(<DepartmentBreadcrumb department="Paintings" />);
    expect(screen.getByRole("navigation", { name: "Breadcrumb" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Home" }).getAttribute("href")).toBe("/");
    expect(screen.getByText("Paintings").getAttribute("aria-current")).toBe("page");
  });
});
