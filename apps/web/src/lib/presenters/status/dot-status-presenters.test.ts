import type { AdminTelephoneBookingRow } from "@/lib/data/http/admin.server";
import { presentTelephoneBookingStatus } from "@/lib/telephone/telephone-booking-status";
import type { EntityDocument } from "@auction/types";
import { STATUS_BADGE_DEFAULT_SHAPE } from "@auction/ui/lax/status-badge";
import { dotToneToBadgeTone } from "@auction/ui/lib/status-presentation-bridge";
import { Lock } from "lucide-react";
import { describe, expect, it } from "vitest";
import {
  documentVisibilityDotStatus,
  pressMentionDotStatus,
  registrationDotStatus,
  saleMediaPublishedDotStatus,
  telephoneBookingDotStatus,
} from "./dot-status-presenters";
import { resolveDotStatusPresentation } from "./resolver";

describe("dot status presenters (kit tones)", () => {
  it("registration goes through the bridge from the resolver tone", () => {
    for (const status of ["pending", "approved", "rejected", "withdrawn"] as const) {
      const legacy = resolveDotStatusPresentation("registration", status);
      expect(registrationDotStatus(status)).toEqual({
        label: legacy.label,
        tone: dotToneToBadgeTone(legacy.tone),
      });
    }
  });

  it("document visibility: public is info, staff only is neutral with a lock", () => {
    for (const kind of ["terms", "catalog"] as const) {
      expect(documentVisibilityDotStatus({ kind } as EntityDocument)).toEqual({
        label: "Public",
        tone: "info",
      });
    }
    expect(documentVisibilityDotStatus({ kind: "other" } as EntityDocument)).toEqual({
      label: "Staff only",
      tone: "neutral",
      icon: Lock,
    });
  });

  it("sale media: published success, draft a neutral ring", () => {
    expect(saleMediaPublishedDotStatus(true)).toEqual({ label: "Published", tone: "success" });
    const draft = saleMediaPublishedDotStatus(false);
    expect(draft).toEqual({ label: "Draft", tone: "neutral" });
    expect(STATUS_BADGE_DEFAULT_SHAPE[draft.tone]).toBe("ring");
  });

  it("draft, public and staff only are all distinct", () => {
    const looks = [
      saleMediaPublishedDotStatus(false),
      documentVisibilityDotStatus({ kind: "terms" } as EntityDocument),
      documentVisibilityDotStatus({ kind: "other" } as EntityDocument),
    ].map((p) => `${p.tone}:${p.icon ? "icon" : "none"}`);
    expect(new Set(looks).size).toBe(3);
  });

  it("telephone booking: requested neutral, confirmed info, in progress live, completed success, rest danger", () => {
    const tone = (s: string) =>
      telephoneBookingDotStatus(s as AdminTelephoneBookingRow["status"]).tone;
    expect(tone("requested")).toBe("neutral");
    expect(tone("confirmed")).toBe("info");
    expect(tone("in_progress")).toBe("live");
    expect(tone("completed")).toBe("success");
    expect(tone("cancelled")).toBe("danger");
    expect(tone("no_answer")).toBe("danger");
  });

  it("staff and client telephone booking maps agree on tones", () => {
    for (const status of [
      "requested",
      "confirmed",
      "in_progress",
      "completed",
      "cancelled",
    ] as const) {
      expect(telephoneBookingDotStatus(status).tone).toBe(
        presentTelephoneBookingStatus(status).tone,
      );
    }
  });

  it("press mention keeps its label in info", () => {
    expect(pressMentionDotStatus("The Times")).toEqual({ label: "The Times", tone: "info" });
  });
});
