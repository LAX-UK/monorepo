import type { AdminSaleRegistrationRow } from "@/lib/data/http/admin-sale-registrations.types";
import type { AdminTelephoneBookingRow } from "@/lib/data/http/admin.server";
import { telephoneBookingStatusLabel } from "@/lib/telephone/telephone-booking-types";
import type { EntityDocument } from "@auction/types";
import type { StatusPresentation } from "@auction/ui/lax/status-badge";
import { dotToneToBadgeTone } from "@auction/ui/lib/status-presentation-bridge";
import { Lock, type LucideIcon } from "lucide-react";
import { resolveDotStatusPresentation } from "./resolver";

/**
 * Label + kit badge tone (the older dot-pill tones go through `dotToneToBadgeTone`). `icon` is
 * for a kind rather than a state: pass it to `StatusBadge` as `icon`.
 */
export type DotStatusPresentation = StatusPresentation & { icon?: LucideIcon };

export function registrationDotStatus(
  status: AdminSaleRegistrationRow["status"],
): DotStatusPresentation {
  const { label, tone } = resolveDotStatusPresentation("registration", status);
  return { label, tone: dotToneToBadgeTone(tone) };
}

export function documentVisibilityDotStatus(doc: EntityDocument): DotStatusPresentation {
  const isPublic = doc.kind === "terms" || doc.kind === "catalog";
  // Public is info; staff only is neutral with a lock, so the two no longer look alike.
  return isPublic
    ? { label: "Public", tone: "info" }
    : { label: "Staff only", tone: "neutral", icon: Lock };
}

export function saleMediaPublishedDotStatus(isPublished: boolean): DotStatusPresentation {
  return {
    label: isPublished ? "Published" : "Draft",
    tone: isPublished ? "success" : "neutral", // draft: ring
  };
}

export function telephoneBookingDotStatus(
  status: AdminTelephoneBookingRow["status"],
): DotStatusPresentation {
  const label = telephoneBookingStatusLabel(status);
  // Same words and tones as `presentTelephoneBookingStatus` (the client map).
  if (status === "requested") return { label, tone: "neutral" }; // awaiting: ring
  if (status === "confirmed") return { label, tone: "info" };
  if (status === "in_progress") return { label, tone: "live" };
  if (status === "completed") return { label, tone: "success" };
  return { label, tone: "danger" };
}

export function pressMentionDotStatus(label: string): DotStatusPresentation {
  return { label, tone: "info" };
}
