import { BuyerOnboardingLoadingSkeleton } from "@/components/onboarding/buyer-onboarding-loading-skeleton";
import { OrgOnboardingLoadingSkeleton } from "@/components/onboarding/org-onboarding-loading-skeleton";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/image", () => ({
  default: ({
    fill: _fill,
    ...props
  }: React.ImgHTMLAttributes<HTMLImageElement> & { fill?: boolean }) => (
    // biome-ignore lint/a11y/useAltText: decorative in the test.
    <img {...props} />
  ),
}));

describe("onboarding loading screens", () => {
  it.each(["interests", "recommendations", "identity"] as const)(
    "announces the %s screen once, as one named busy status with hidden placeholders",
    (variant) => {
      const { container } = render(<BuyerOnboardingLoadingSkeleton variant={variant} />);
      const status = screen.getByRole("status");
      expect(status).toHaveTextContent(`Loading ${variant} onboarding`);
      expect(status).toHaveAttribute("aria-busy", "true");
      expect(screen.getAllByRole("status")).toHaveLength(1);
      expect(status.querySelector("[aria-hidden='true']")).not.toBeNull();
      expect(container.querySelector("main#main-content")).not.toBeNull();
    },
  );

  it("draws the organisation step as one named busy status", () => {
    render(<OrgOnboardingLoadingSkeleton />);
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("Loading onboarding");
    expect(status).toHaveAttribute("aria-busy", "true");
  });
});
