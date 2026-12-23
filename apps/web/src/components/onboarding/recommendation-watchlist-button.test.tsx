import { RecommendationWatchlistButton } from "@/components/onboarding/recommendation-watchlist-button";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  toggle: vi.fn(),
  state: {
    watching: false,
    busy: false,
    error: null as string | null,
    announce: null as string | null,
  },
}));
vi.mock("@/lib/watchlist/use-watchlist-toggle", () => ({
  useWatchlistToggle: () => ({ ...mocks.state, toggle: mocks.toggle }),
}));

describe("RecommendationWatchlistButton", () => {
  beforeEach(() => {
    mocks.toggle.mockReset();
    Object.assign(mocks.state, { watching: false, busy: false, error: null, announce: null });
  });

  it("toggles through an accurately labelled pressed control", () => {
    render(
      <RecommendationWatchlistButton
        lotId="lot-1"
        lotTitle="Blue Study"
        initialWatching={false}
        loginNextPath="/onboarding/recommendations"
      />,
    );
    // The name holds the visible word, so voice control can say "Watch" (WCAG 2.5.3, CSW-110).
    const button = screen.getByRole("button", { name: "Watch Blue Study" });
    expect(button).toHaveTextContent(/^Watch/);
    expect(button).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(button);
    expect(mocks.toggle).toHaveBeenCalledOnce();
  });

  it("reads Watching, pressed, once the lot is watched", () => {
    Object.assign(mocks.state, { watching: true });
    render(
      <RecommendationWatchlistButton
        lotId="lot-1"
        lotTitle="Blue Study"
        initialWatching
        loginNextPath="/onboarding/recommendations"
      />,
    );
    const button = screen.getByRole("button", { name: "Watching Blue Study" });
    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(button.getAttribute("aria-label")).toBeNull();
  });

  it("announces state and errors while preventing duplicate interaction", () => {
    Object.assign(mocks.state, {
      watching: true,
      busy: true,
      error: "We couldn’t change Watching for this lot. Try again.",
    });
    render(
      <RecommendationWatchlistButton
        lotId="lot-1"
        lotTitle="Blue Study"
        initialWatching
        loginNextPath="/onboarding/recommendations"
      />,
    );
    // The kit's busy state: announced as busy and every press ignored, as the disabled button did.
    const button = screen.getByRole("button", { name: "Updating… Blue Study" });
    expect(button).toHaveAttribute("aria-busy", "true");
    fireEvent.click(button);
    expect(mocks.toggle).not.toHaveBeenCalled();
    expect(
      screen.getByText("We couldn’t change Watching for this lot. Try again."),
    ).toHaveAttribute("aria-live", "polite");
  });
});
