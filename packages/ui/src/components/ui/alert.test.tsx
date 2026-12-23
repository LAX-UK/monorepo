import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Alert, AlertDescription, AlertTitle, alertRoleForVariant } from "./alert.js";

describe("Alert inverse variant", () => {
  it("uses the CTA fill and text tokens", () => {
    render(
      <Alert variant="inverse">
        <AlertTitle>You're almost ready</AlertTitle>
        <AlertDescription>Add a few more details.</AlertDescription>
      </Alert>,
    );
    const alert = screen.getByRole("status");
    expect(alert.className).toContain("bg-cta-bg");
    expect(alert.className).toContain("text-cta-on");
    expect(alert.className).toContain("[&>svg]:text-cta-on");
    expect(alert.className).not.toContain("[&>svg]:text-on-surface");
  });

  it("keeps the default variant unchanged", () => {
    render(<Alert>Saved</Alert>);
    expect(screen.getByRole("status").className).toContain("bg-surface-container-low");
  });
});

describe("Alert role by variant (CSW-80)", () => {
  it("announces only a failure as an urgent alert", () => {
    expect(alertRoleForVariant("destructive")).toBe("alert");
    for (const variant of ["default", "warning", "success", "inverse", null, undefined] as const) {
      expect(alertRoleForVariant(variant)).toBe("status");
    }
  });

  it("renders a static notice as a polite status, so it is not read out as an alert on load", () => {
    render(<Alert variant="warning">Your ID check is due</Alert>);
    expect(screen.getByRole("status")).toHaveTextContent("Your ID check is due");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("renders a failure as an alert", () => {
    render(<Alert variant="destructive">We couldn’t save your changes.</Alert>);
    expect(screen.getByRole("alert")).toHaveTextContent("We couldn’t save your changes.");
  });

  it("has no axe violations in either role", async () => {
    const { container } = render(
      <>
        <Alert variant="warning">
          <AlertTitle>Your ID check is due</AlertTitle>
          <AlertDescription>Upload a document before the sale.</AlertDescription>
        </Alert>
        <Alert variant="destructive">We couldn’t save your changes.</Alert>
      </>,
    );
    const axe = (await import("axe-core")).default;
    const results = await axe.run(container, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
      rules: { "color-contrast": { enabled: false } },
    });
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });

  it("lets the caller choose the role", () => {
    render(
      <Alert variant="warning" role="note">
        Deletion scheduled
      </Alert>,
    );
    expect(screen.getByRole("note")).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("AlertTitle heading level", () => {
  it("is an h2 by default, so it follows the page title without skipping a level", () => {
    render(<AlertTitle>Could not load bids</AlertTitle>);
    expect(screen.getByRole("heading", { level: 2, name: "Could not load bids" })).toBeTruthy();
  });

  it("takes the level that fits where the alert sits", () => {
    render(<AlertTitle as="h3">Could not load bids</AlertTitle>);
    expect(screen.getByRole("heading", { level: 3 })).toBeTruthy();
  });
});
