// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import FeaturedOnHomeLoading from "./editorial/featured/loading";
import FramingLoading from "./framing/loading";
import DeliveryRegionsLoading from "./settings/delivery-regions/loading";

afterEach(cleanup);

describe("staff loading routes", () => {
  it.each([
    ["Framing", FramingLoading],
    ["Delivery regions", DeliveryRegionsLoading],
    ["Featured on home", FeaturedOnHomeLoading],
  ])("%s shows its real title while busy", (title, Loading) => {
    const { container } = render(<Loading />);
    expect(screen.getByRole("heading", { level: 1, name: title })).toBeTruthy();
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
  });

  it("framing names its real columns", () => {
    render(<FramingLoading />);
    for (const name of ["Option", "Lead time", "Status", "Used on"]) {
      expect(screen.getAllByText(name).length).toBeGreaterThan(0);
    }
  });
});
