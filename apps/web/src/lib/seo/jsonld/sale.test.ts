import type { Sale } from "@auction/types";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { saleEventJsonLd } from "./sale";

vi.mock("@/lib/site-url", () => ({ getSiteUrl: () => "https://bid.example.test" }));

const sale = (overrides: Partial<Sale> = {}): Sale =>
  ({
    id: "s1",
    slug: "autumn-sale",
    title: "Autumn Sale",
    description: "Fine art.",
    status: "scheduled",
    deliveryMode: "online",
    startTime: "2026-12-01T10:00:00.000Z",
    endTime: "2026-12-02T10:00:00.000Z",
    coverImages: [],
    locationName: "Saleroom",
    locationCity: "London",
    ...overrides,
  }) as unknown as Sale;

describe("saleEventJsonLd", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_MEDIA_BASE_URL = "https://media.example.test";
  });

  it("describes an online-only sale with a VirtualLocation url, mode, status and organizer", () => {
    const ld = saleEventJsonLd(sale());

    expect(ld.eventAttendanceMode).toBe("https://schema.org/OnlineEventAttendanceMode");
    expect(ld.location).toEqual({
      "@type": "VirtualLocation",
      url: expect.stringMatching(/^https:\/\/bid\.example\.test\//),
    });
    expect(ld.eventStatus).toBe("https://schema.org/EventScheduled");
    expect(ld.organizer).toMatchObject({
      "@type": "Organization",
      url: "https://bid.example.test",
    });
    expect(ld.startDate).toBe("2026-12-01T10:00:00.000Z");
  });

  it("describes an onsite sale with a Place", () => {
    const ld = saleEventJsonLd(sale({ deliveryMode: "onsite" }));

    expect(ld.eventAttendanceMode).toBe("https://schema.org/OfflineEventAttendanceMode");
    expect(ld.location).toMatchObject({ "@type": "Place", name: "Saleroom" });
  });

  it("describes a hybrid sale as mixed attendance with both a Place and a VirtualLocation", () => {
    const ld = saleEventJsonLd(sale({ deliveryMode: "hybrid" }));

    expect(ld.eventAttendanceMode).toBe("https://schema.org/MixedEventAttendanceMode");
    expect(ld.location).toEqual([
      expect.objectContaining({ "@type": "Place" }),
      expect.objectContaining({ "@type": "VirtualLocation" }),
    ]);
  });

  it("adds the cover as an absolute image when there is one", () => {
    expect(saleEventJsonLd(sale({ coverImages: ["uploads/cover.jpg"] })).image).toEqual([
      "https://media.example.test/uploads/cover.jpg",
    ]);
    expect(saleEventJsonLd(sale()).image).toBeUndefined();
  });

  it("marks an ended sale completed", () => {
    expect(saleEventJsonLd(sale({ status: "ended" })).eventStatus).toBe(
      "https://schema.org/EventCompleted",
    );
  });
});
