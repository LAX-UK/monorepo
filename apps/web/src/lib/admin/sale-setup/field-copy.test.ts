import { saleDeliveryModes } from "@auction/types";
import { describe, expect, it } from "vitest";
import { deliveryModePublicHint } from "./field-copy";

describe("deliveryModePublicHint", () => {
  it("tells staff the wording bidders see for each format", () => {
    expect(deliveryModePublicHint("online")).toBe("Bidders see this sale as “Online”.");
    expect(deliveryModePublicHint("onsite")).toBe("Bidders see this sale as “In the room”.");
    expect(deliveryModePublicHint("hybrid")).toBe(
      "Bidders see this sale as “In the room and online”.",
    );
  });

  it("has a hint for every format", () => {
    for (const mode of saleDeliveryModes) expect(deliveryModePublicHint(mode)).toBeTruthy();
  });
});
