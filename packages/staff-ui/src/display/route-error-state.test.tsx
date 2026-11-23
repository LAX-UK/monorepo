import { fireEvent, render, screen } from "@testing-library/react";
import type * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { ROUTE_ERROR_COPY, RouteErrorState } from "./route-error-state.js";

async function axeViolations(container: Element) {
  const axe = (await import("axe-core")).default;
  const results = await axe.run(container, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    // jsdom does not lay out or paint, so contrast is checked in the browser captures.
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations.map((v) => `${v.id}: ${v.help}`);
}

const failure = Object.assign(new Error("boom"), { digest: "abc123" });

describe("RouteErrorState", () => {
  it("titles the failure with the nav label and says one sentence", () => {
    render(<RouteErrorState error={failure} reset={vi.fn()} label="Payments" backHref="/admin" />);
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Payments could not load" }),
    ).toBeVisible();
    expect(screen.getByText(ROUTE_ERROR_COPY.description)).toBeInTheDocument();
  });

  it("falls back to “This page could not load” without a label", () => {
    render(<RouteErrorState error={failure} reset={vi.fn()} backHref="/overview" />);
    expect(screen.getByRole("heading", { name: "This page could not load" })).toBeInTheDocument();
  });

  it("offers Back to overview, then Try again as the primary action, last", () => {
    const reset = vi.fn();
    render(<RouteErrorState error={failure} reset={reset} backHref="/overview" />);
    const back = screen.getByRole("link", { name: "Back to overview" });
    const retry = screen.getByRole("button", { name: "Try again" });
    expect(back).toHaveAttribute("href", "/overview");
    expect(back.compareDocumentPosition(retry) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(retry);
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it("uses the app's link component for the way back", () => {
    const AppLink = ({ href, children, ...rest }: React.ComponentProps<"a">) => (
      <a data-app-link href={href} {...rest}>
        {children}
      </a>
    );
    render(<RouteErrorState error={failure} reset={vi.fn()} backHref="/admin" Link={AppLink} />);
    expect(screen.getByRole("link", { name: "Back to overview" })).toHaveAttribute("data-app-link");
  });

  it("reports the error once, not on every render", () => {
    const report = vi.fn();
    const { rerender } = render(
      <RouteErrorState error={failure} reset={vi.fn()} report={report} backHref="/admin" />,
    );
    rerender(<RouteErrorState error={failure} reset={vi.fn()} report={report} backHref="/admin" />);
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith(failure);
  });

  it("can sit under a page heading and take another sentence", () => {
    render(
      <RouteErrorState
        error={failure}
        reset={vi.fn()}
        label="Orders"
        backHref="/overview"
        headingLevel="h2"
        description="boom"
      />,
    );
    expect(screen.getByRole("heading", { level: 2, name: "Orders could not load" })).toBeVisible();
    expect(screen.getByText("boom")).toBeInTheDocument();
  });

  it("has no axe violations", async () => {
    const { container } = render(
      <main>
        <RouteErrorState error={failure} reset={vi.fn()} label="Payments" backHref="/admin" />
      </main>,
    );
    expect(await axeViolations(container)).toEqual([]);
  });
});
