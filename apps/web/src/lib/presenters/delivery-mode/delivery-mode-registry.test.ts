import { describe, expect, it } from "vitest";
import {
  DELIVERY_MODE_REGISTRY,
  deliveryModeShortLabel,
  presentDeliveryMode,
} from "./delivery-mode-registry";
import { resolveDeliveryModePresentation } from "./resolve-delivery-mode";

describe("delivery-mode registry", () => {
  it("maps all delivery modes to staff labels and badge tones", () => {
    expect(DELIVERY_MODE_REGISTRY.online).toEqual({ label: "Online", tone: "info" });
    expect(DELIVERY_MODE_REGISTRY.onsite).toEqual({ label: "Onsite", tone: "warning" });
    expect(DELIVERY_MODE_REGISTRY.hybrid).toEqual({ label: "Hybrid", tone: "accepted" });
  });

  it("deliveryModeShortLabel delegates to registry", () => {
    expect(deliveryModeShortLabel("online")).toBe("Online");
    expect(deliveryModeShortLabel("onsite")).toBe("Onsite");
    expect(deliveryModeShortLabel("hybrid")).toBe("Hybrid");
  });

  it("resolveDeliveryModePresentation returns registry entry", () => {
    expect(resolveDeliveryModePresentation("hybrid")).toEqual({
      label: "Hybrid",
      tone: "accepted",
    });
  });
});

describe("presentDeliveryMode", () => {
  it("is the registry as a status map", () => {
    expect(presentDeliveryMode("online")).toEqual({ label: "Online", tone: "info" });
    expect(presentDeliveryMode("onsite")).toEqual({ label: "Onsite", tone: "warning" });
    expect(presentDeliveryMode("hybrid")).toEqual({ label: "Hybrid", tone: "accepted" });
  });

  it("renders an unknown mode humanised and neutral", () => {
    expect(presentDeliveryMode("pop_up")).toEqual({ label: "Pop up", tone: "neutral" });
  });
});
