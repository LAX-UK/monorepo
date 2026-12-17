import type { AdminTelephoneBookingRow } from "@/lib/data/http/admin.server";
import type { EntityDocument } from "@auction/types";
import { dotToneToBadgeTone } from "@auction/ui/lib/status-presentation-bridge";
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

  it("document visibility: public and staff only are both info (public/pending → info)", () => {
    expect(documentVisibilityDotStatus({ kind: "terms" } as EntityDocument)).toEqual({
      label: "Public",
      tone: "info",
    });
    expect(documentVisibilityDotStatus({ kind: "catalog" } as EntityDocument)).toEqual({
      label: "Public",
      tone: "info",
    });
    expect(documentVisibilityDotStatus({ kind: "other" } as EntityDocument)).toEqual({
      label: "Staff only",
      tone: "info",
    });
  });

  it("sale media: published success, draft info", () => {
    expect(saleMediaPublishedDotStatus(true)).toEqual({ label: "Published", tone: "success" });
    expect(saleMediaPublishedDotStatus(false)).toEqual({ label: "Draft", tone: "info" });
  });

  it("telephone booking: requested info, confirmed/in progress live, completed success, rest danger", () => {
    const tone = (s: string) =>
      telephoneBookingDotStatus(s as AdminTelephoneBookingRow["status"]).tone;
    expect(tone("requested")).toBe("info");
    expect(tone("confirmed")).toBe("live");
    expect(tone("in_progress")).toBe("live");
    expect(tone("completed")).toBe("success");
    expect(tone("cancelled")).toBe("danger");
    expect(tone("no_answer")).toBe("danger");
  });

  it("press mention keeps its label in info", () => {
    expect(pressMentionDotStatus("The Times")).toEqual({ label: "The Times", tone: "info" });
  });
});
