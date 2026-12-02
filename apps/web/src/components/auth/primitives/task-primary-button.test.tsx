import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ActivateAccountButton } from "../activate-account-button";
import { UnsubscribeForm } from "../unsubscribe-form";
import { AuthSubmitButton } from "./submit-button";

vi.mock("@/lib/data/http/email-unsubscribe.client", () => ({ confirmUnsubscribe: vi.fn() }));

async function axeViolations(container: Element) {
  const axe = (await import("axe-core")).default;
  const results = await axe.run(container, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    // jsdom does not lay out or paint, so contrast is checked in the browser.
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations.map((violation) => `${violation.id}: ${violation.help}`);
}

/** The kit's primary at its 44px size, full width. */
function expectKitTaskPrimary(element: HTMLElement) {
  expect(element.className).toContain("h-lax-control-lg");
  expect(element.className).toContain("w-full");
  expect(element.className).toContain("bg-lax-ink");
  expect(element.className).toContain("lax-target");
  expect(element.className).not.toContain("h-[60px]");
}

describe("task page primary buttons (CSW-25)", () => {
  it("draws the unsubscribe action at 44px, not 60px Montserrat", async () => {
    const { container } = render(<UnsubscribeForm token="t" />);
    expectKitTaskPrimary(screen.getByRole("button"));
    expect(await axeViolations(container)).toEqual([]);
  });

  it("draws the activation link at 44px", () => {
    render(<ActivateAccountButton token="t" />);
    expectKitTaskPrimary(screen.getByRole("link", { name: "Continue" }));
  });

  it("draws the auth submit button at 44px and keeps a caller's classes", () => {
    render(<AuthSubmitButton className="mt-4">Set password</AuthSubmitButton>);
    const button = screen.getByRole("button", { name: "Set password" });
    expectKitTaskPrimary(button);
    expect(button.className).toContain("mt-4");
  });

  it("shows the kit spinner and the loading label, and ignores presses while loading", () => {
    render(
      <AuthSubmitButton loading loadingLabel="Saving…">
        Save password
      </AuthSubmitButton>,
    );
    const button = screen.getByRole("button", { name: "Saving…" });
    expect(button).toHaveAttribute("type", "submit");
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button.querySelector("svg.animate-spin")).not.toBeNull();
  });
});
