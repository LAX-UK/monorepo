import { Laptop, MapPin, MonitorSmartphone } from "lucide-react";
import { describe, expect, it } from "vitest";
import { DELIVERY_MODE_REGISTRY, deliveryModeShortLabel } from "./delivery-mode-registry";
import { resolveDeliveryModePresentation } from "./resolve-delivery-mode";

describe("delivery-mode registry", () => {
  it("maps each mode to its staff label, one neutral tone and a kind icon", () => {
    expect(DELIVERY_MODE_REGISTRY.online).toEqual({
      label: "Online",
      tone: "neutral",
      icon: Laptop,
    });
    expect(DELIVERY_MODE_REGISTRY.onsite).toEqual({
      label: "Onsite",
      tone: "neutral",
      icon: MapPin,
    });
    expect(DELIVERY_MODE_REGISTRY.hybrid).toEqual({
      label: "Hybrid",
      tone: "neutral",
      icon: MonitorSmartphone,
    });
  });

  it("deliveryModeShortLabel delegates to registry", () => {
    expect(deliveryModeShortLabel("online")).toBe("Online");
    expect(deliveryModeShortLabel("onsite")).toBe("Onsite");
    expect(deliveryModeShortLabel("hybrid")).toBe("Hybrid");
  });

  it("resolveDeliveryModePresentation returns registry entry", () => {
    expect(resolveDeliveryModePresentation("hybrid")).toBe(DELIVERY_MODE_REGISTRY.hybrid);
  });
});
