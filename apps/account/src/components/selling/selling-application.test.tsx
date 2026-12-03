// @vitest-environment jsdom
import type { SellingApplicationVm } from "@/server/domain/selling/selling-application.vm";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SellingApplication } from "./selling-application";

afterEach(cleanup);

const view: Extract<SellingApplicationVm, { kind: "application" }> = {
  kind: "application",
  reference: "APP-1",
  status: { label: "In review", tone: "info" },
  next: "We will be in touch.",
  sentOn: "28 October 2026",
  journey: [
    { id: "sent", label: "Submitted", reached: true, current: false },
    { id: "review", label: "In review", reached: true, current: true },
    { id: "decision", label: "Decision", reached: false, current: false },
  ],
  message: { label: "From the gallery", text: "Could you send more images?" },
  reapplyOn: null,
  action: { label: "Add images", href: "https://lax.art/apply", emphasis: "primary" },
};

describe("SellingApplication", () => {
  it("draws the journey, the message rule and the action in kit tokens, not the product accent", () => {
    const { container } = render(<SellingApplication view={view} />);
    expect(container.innerHTML).not.toContain("product-accent");
    expect(container.innerHTML).not.toContain("cta-bg");
    expect(container.innerHTML).toContain("bg-lax-ink");
  });

  it("keeps the current step marked and the unreached step named", () => {
    render(<SellingApplication view={view} />);
    expect(
      screen
        .getByText("In review", { selector: "li *" })
        .closest("li")
        ?.getAttribute("aria-current"),
    ).toBe("step");
    expect(screen.getByText("(not yet)")).toBeTruthy();
  });

  it("offers the next step as a kit button link", () => {
    render(<SellingApplication view={view} />);
    const link = screen.getByRole("link", { name: "Add images" });
    expect(link.getAttribute("href")).toBe("https://lax.art/apply");
    expect(link.className).toContain("rounded-lax-control");
  });
});
