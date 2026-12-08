import type { HomeSections } from "@/lib/home-sections/types";
import type { HomeStateResult } from "@auction/domain";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const visible = vi.hoisted(() => vi.fn());

vi.mock("@/lib/home-sections/build-home-sections", () => ({ visibleHomeSections: visible }));
vi.mock("./home-alerts-band", () => ({ HomeAlertsBand: () => <div data-testid="alerts" /> }));
vi.mock("./home-artists", () => ({ HomeArtistsSection: () => null }));
vi.mock("./home-coming-up", () => ({ HomeComingUpSection: () => null }));
vi.mock("./home-departments", () => ({ HomeDepartmentsSection: () => null }));
vi.mock("./home-for-you", () => ({ HomeForYou: () => <div data-testid="for-you" /> }));
vi.mock("./home-lot-grid", () => ({ HomeLotGrid: () => null }));
vi.mock("./home-press", () => ({ HomePressSection: () => null }));
vi.mock("./home-results-band", () => ({ HomeResultsBandSection: () => null }));
vi.mock("./home-selling-band", () => ({ HomeSellingBand: () => null }));

import { HomeSectionsView } from "./home-sections-view";

afterEach(cleanup);

const watch = { isAuthenticated: false, watchedLotIds: [], canParticipate: true };

function homeState(state: HomeStateResult["state"]): HomeStateResult {
  return { state } as HomeStateResult;
}

describe("HomeSectionsView", () => {
  it("names the home state on the wrapper, for the speed gate", () => {
    visible.mockReturnValue(["alerts"]);
    const { container } = render(
      <HomeSectionsView
        homeState={homeState("justEnded")}
        sections={{ alerts: { thumbnails: [] } } as unknown as HomeSections}
        watch={watch}
      />,
    );
    expect(container.querySelector("[data-home-state]")?.getAttribute("data-home-state")).toBe(
      "justEnded",
    );
    expect(container.querySelector('[data-home-section="alerts"]')).not.toBeNull();
  });

  it("adds no bottom space for a page whose only section is the For you row", () => {
    visible.mockReturnValue(["forYou"]);
    const { container } = render(
      <HomeSectionsView
        homeState={homeState("live")}
        sections={{ forYou: true } as unknown as HomeSections}
        watch={watch}
      />,
    );
    expect(container.querySelector("[data-home-state]")?.className).toBe("");
  });

  it("places the For you row where the state's order puts it", () => {
    visible.mockReturnValue(["alerts", "forYou"]);
    const { container } = render(
      <HomeSectionsView
        homeState={homeState("live")}
        sections={{ forYou: true, alerts: { thumbnails: [] } } as unknown as HomeSections}
        watch={watch}
      />,
    );
    const order = [...container.querySelectorAll("[data-home-section]")].map((el) =>
      el.getAttribute("data-home-section"),
    );
    expect(order).toEqual(["alerts", "forYou"]);
    expect(container.querySelector('[data-testid="for-you"]')).not.toBeNull();
  });

  it("draws nothing when no section has content", () => {
    visible.mockReturnValue([]);
    const { container } = render(
      <HomeSectionsView homeState={homeState("live")} sections={{}} watch={watch} />,
    );
    expect(container.firstChild).toBeNull();
  });
});
