import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SaleroomHeroTimingBlock } from "./saleroom-hero-timing-block";

describe("SaleroomHeroTimingBlock for a sale run on ATG", () => {
  it("shows no Opens in, Closes in or preview line", () => {
    const hero = {
      status: "active",
      startTime: "2026-01-10T12:00:00Z",
      endTime: "2026-01-14T19:00:00Z",
      previewOpensIso: "2026-01-08T12:00:00Z",
      deliveryMode: "online",
      external: { lotsLabel: null },
    } as never;
    const { container } = render(<SaleroomHeroTimingBlock hero={hero} />);
    expect(container).toBeEmptyDOMElement();
  });
});
