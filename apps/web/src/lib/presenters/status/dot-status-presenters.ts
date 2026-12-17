import type { AdminSaleRegistrationRow } from "@/lib/data/http/admin-sale-registrations.types";
import type { AdminTelephoneBookingRow } from "@/lib/data/http/admin.server";
import { telephoneBookingStatusLabel } from "@/lib/telephone/telephone-booking-types";
import type { EntityDocument } from "@auction/types";
import type { StatusPresentation } from "@auction/ui/lax/status-badge";
import { dotToneToBadgeTone } from "@auction/ui/lib/status-presentation-bridge";
import { resolveDotStatusPresentation } from "./resolver";

/** Label + kit badge tone (the older dot-pill tones go through `dotToneToBadgeTone`). */
export type DotStatusPresentation = StatusPresentation;

export function registrationDotStatus(
  status: AdminSaleRegistrationRow["status"],
): DotStatusPresentation {
  const { label, tone } = resolveDotStatusPresentation("registration", status);
  return { label, tone: dotToneToBadgeTone(tone) };
}

export function documentVisibilityDotStatus(doc: EntityDocument): DotStatusPresentation {
  const isPublic = doc.kind === "terms" || doc.kind === "catalog";
  return {
    label: isPublic ? "Public" : "Staff only",
    tone: "info", // was info / pending, both info in the kit
  };
}

export function saleMediaPublishedDotStatus(isPublished: boolean): DotStatusPresentation {
  return {
    label: isPublished ? "Published" : "Draft",
    tone: isPublished ? "success" : "info", // draft → info
  };
}

export function telephoneBookingDotStatus(
  status: AdminTelephoneBookingRow["status"],
): DotStatusPresentation {
  const label = telephoneBookingStatusLabel(status);
  if (status === "requested") return { label, tone: "info" }; // draft
  if (status === "confirmed" || status === "in_progress") return { label, tone: "live" };
  if (status === "completed") return { label, tone: "success" };
  return { label, tone: "danger" }; // critical
}

export function pressMentionDotStatus(label: string): DotStatusPresentation {
  return { label, tone: "info" };
}
