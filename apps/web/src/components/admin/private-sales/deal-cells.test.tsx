import { PRIVATE_SALE_DEAL_STAGES } from "@auction/types";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DealStageBadge } from "./deal-cells";

afterEach(cleanup);

describe("DealStageBadge", () => {
  it.each(PRIVATE_SALE_DEAL_STAGES)("shows the %s stage as a kit badge with its words", (stage) => {
    const { container } = render(<DealStageBadge stage={stage} />);
    const badge = container.firstElementChild as HTMLElement;
    expect(badge.dataset.tone).toBeTruthy();
    expect(badge.querySelector("[data-shape]")).not.toBeNull();
    expect(screen.getByText(/^[A-Z][a-z]+$/)).toBeTruthy();
  });

  it("keeps the settled stage green with a check", () => {
    const { container } = render(<DealStageBadge stage="settled" />);
    const badge = container.firstElementChild as HTMLElement;
    expect(badge.dataset.tone).toBe("success");
    expect(badge.querySelector("[data-shape=check]")).not.toBeNull();
  });
});
