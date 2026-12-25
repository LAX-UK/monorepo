import { coerceToDate } from "@/lib/data/http/parse";
import { NEEDS_CHANGES_LABEL } from "@/lib/presenters/status/labels";
import { LONDON_TIME_ZONE, dayOffset, formatDate } from "@auction/datetime";
import type { UserNotification } from "@auction/types";
import {
  BellRing,
  CalendarDays,
  Clock,
  CreditCard,
  Eye,
  FileSearch,
  FileText,
  Gavel,
  Landmark,
  type LucideIcon,
  MessageSquare,
  PackageCheck,
  ShieldAlert,
  ShieldCheck,
  Trophy,
  Truck,
  UserRoundCog,
  UserRoundX,
  Users,
  XCircle,
} from "lucide-react";

/** Visual tone for a notification type. Keep it small — Tailwind classes
 * applied at render time map directly to these values.
 */
export type NotificationTone = "neutral" | "info" | "success" | "warn" | "danger";

export type NotificationPresentation = {
  label: string;
  Icon: LucideIcon;
  tone: NotificationTone;
};

/** Pure mapper from a notification's `type` field to its presentation.
 *
 * Open for extension — adding a new `type` only requires appending a branch
 * here; consumers (row component, presenters) don't change.
 */
export function notificationTypePresenter(type: string): NotificationPresentation {
  if (type.startsWith("outbid")) {
    return { label: "Outbid", Icon: Gavel, tone: "warn" };
  }
  if (type === "lot_won") {
    return { label: "Won", Icon: Trophy, tone: "success" };
  }
  if (type === "lot_lost") {
    return { label: "Lost", Icon: XCircle, tone: "neutral" };
  }
  if (type === "buyer_default_notice") {
    return { label: "Sale update", Icon: CreditCard, tone: "warn" };
  }
  if (type === "reoffer_offer" || type === "reoffer_offer_reminder") {
    return { label: "Offer for you", Icon: Gavel, tone: "info" };
  }
  if (type === "reoffer_offer_closed") {
    return { label: "Offer ended", Icon: Gavel, tone: "neutral" };
  }
  if (type === "payment_reminder") {
    return { label: "Payment reminder", Icon: CreditCard, tone: "warn" };
  }
  if (type === "payment_due" || type.startsWith("payment")) {
    return { label: "Payment", Icon: CreditCard, tone: "info" };
  }
  if (type === "collection_cancelled") {
    return { label: "Collection cancelled", Icon: CalendarDays, tone: "warn" };
  }
  if (type === "collection_reminder") {
    return { label: "Collection tomorrow", Icon: CalendarDays, tone: "info" };
  }
  if (type === "collection_booked" || type === "collection_changed") {
    return { label: "Collection", Icon: CalendarDays, tone: "info" };
  }
  if (type === "lot_ready_for_collection") {
    return { label: "Ready to collect", Icon: PackageCheck, tone: "info" };
  }
  if (type === "lot_shipped") {
    return { label: "Shipped", Icon: Truck, tone: "info" };
  }
  if (type === "lot_delivered") {
    return { label: "Delivered", Icon: PackageCheck, tone: "success" };
  }
  if (type === "ending_soon" || type === "lot_ending_soon") {
    return { label: "Ending soon", Icon: Clock, tone: "warn" };
  }
  if (type === "kyc_resubmission_required") {
    return { label: "Identity", Icon: ShieldAlert, tone: "warn" };
  }
  if (type === "kyc_approved") {
    return { label: "Identity", Icon: ShieldCheck, tone: "success" };
  }
  if (type === "kyc_declined") {
    return { label: "Identity", Icon: ShieldAlert, tone: "warn" };
  }
  if (type === "sale_registration_decided") {
    return { label: "Registration", Icon: Gavel, tone: "info" };
  }
  if (type === "bidding_limit_changed") {
    return { label: "Bidding limit", Icon: Gavel, tone: "neutral" };
  }
  if (type === "sale_cancelled") {
    return { label: "Sale cancelled", Icon: XCircle, tone: "neutral" };
  }
  if (type === "staff_role_expired" || type === "staff_role_expired_admin") {
    return { label: "Staff role", Icon: UserRoundX, tone: "neutral" };
  }
  if (type === "staff_role_changed" || type === "staff_role_changed_admin") {
    return { label: "Staff role", Icon: UserRoundCog, tone: "info" };
  }
  if (type === "submission_received_for_review") {
    return { label: "Consignment", Icon: BellRing, tone: "info" };
  }
  if (type === "submission_approved") {
    return { label: "Accepted", Icon: Trophy, tone: "success" };
  }
  if (type === "submission_converted") {
    return { label: "Accepted", Icon: FileText, tone: "success" };
  }
  if (type === "submission_rejected") {
    return { label: "Not accepted", Icon: XCircle, tone: "neutral" };
  }
  if (type === "submission_draft_reminder") {
    return { label: "Consignment reminder", Icon: Clock, tone: "info" };
  }
  if (type === "submission_changes_requested") {
    return { label: NEEDS_CHANGES_LABEL, Icon: FileText, tone: "warn" };
  }
  if (type === "consignment_agreement_reminder") {
    return { label: "Agreement waiting", Icon: FileText, tone: "warn" };
  }
  // Membership and access: the people icon Team uses.
  if (type === "access_requested") {
    return { label: "Access request", Icon: Users, tone: "info" };
  }
  if (type === "access_request_decided") {
    return { label: "Access decision", Icon: Users, tone: "neutral" };
  }
  if (type === "organisation_member_left") {
    return { label: "Member left", Icon: Users, tone: "neutral" };
  }
  if (type === "delivery_quote_ready" || type === "delivery_quote_declined") {
    return { label: "Delivery quote", Icon: Truck, tone: "info" };
  }
  if (type === "payout_problem" || type === "payout_bank_changed") {
    return { label: "Payouts", Icon: Landmark, tone: "warn" };
  }
  if (type === "bid_amount_capped") {
    return { label: "Maximum lowered", Icon: Gavel, tone: "warn" };
  }
  if (type === "bid_refused_limit") {
    return { label: "Bid refused", Icon: Gavel, tone: "warn" };
  }
  if (type === "consignment_update") {
    return { label: "Consignment update", Icon: FileText, tone: "neutral" };
  }
  if (type === "consignment_message") {
    return { label: "Message", Icon: MessageSquare, tone: "info" };
  }
  if (type === "source_of_funds_documents_requested") {
    return { label: "Source of funds", Icon: ShieldAlert, tone: "warn" };
  }
  if (type === "source_of_funds_approved") {
    return { label: "SoF verified", Icon: ShieldAlert, tone: "success" };
  }
  if (type === "source_of_funds_rejected") {
    return { label: "SoF review", Icon: ShieldAlert, tone: "danger" };
  }
  if (type === "sale_announced") {
    return { label: "New sale", Icon: CalendarDays, tone: "info" };
  }
  if (type === "artist_lots_listed" || type === "search_lots_listed") {
    return { label: "New lots", Icon: Eye, tone: "info" };
  }
  if (type.startsWith("watchlist")) {
    return { label: "Watching", Icon: Eye, tone: "info" };
  }
  if (type === "condition_report_ready") {
    return { label: "Condition report", Icon: FileText, tone: "success" };
  }
  if (type === "condition_report_declined") {
    return { label: "Condition report", Icon: FileSearch, tone: "warn" };
  }
  return { label: humanizeType(type), Icon: BellRing, tone: "neutral" };
}

function humanizeType(type: string): string {
  if (!type) return "Notification";
  const spaced = type.replace(/_/g, " ").trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** Compact "x ago" / fallback locale date string. Pure, side-effect free. */
export function relativeTime(date: Date, now: Date = new Date()): string {
  const diffMs = now.getTime() - date.getTime();
  if (!Number.isFinite(diffMs)) return "";
  if (diffMs < 0) return "just now";
  const seconds = Math.round(diffMs / 1000);
  if (seconds < 60) return `${Math.max(1, seconds)}s ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  const weeks = Math.round(days / 7);
  if (weeks < 5) return `${weeks}w ago`;
  return formatDate(date, LONDON_TIME_ZONE);
}

/** Date bands used to group rows in the inbox. Order is meaningful. */
export const DATE_BANDS = ["Today", "Yesterday", "This week", "Earlier"] as const;
export type DateBand = (typeof DATE_BANDS)[number];

/** Returns the band a given date belongs to, relative to `now`. Pure. */
export function dateBand(date: Date | string | number, now: Date = new Date()): DateBand {
  const resolved = coerceToDate(date);
  if (Number.isNaN(resolved.getTime())) return "Earlier";
  // Days are London days, so a notification sits under the same heading on the server and in
  // a browser in any time zone.
  const offset = dayOffset(resolved, now, LONDON_TIME_ZONE);
  if (offset >= 0) return "Today";
  if (offset === -1) return "Yesterday";
  if (offset >= -7) return "This week";
  return "Earlier";
}

export type NotificationGroup = {
  band: DateBand;
  items: UserNotification[];
};

/** Groups items into the {@link DATE_BANDS}, unread first within each day, otherwise in the
 * server's newest-first order (the sort is stable).
 */
export function groupByDateBand(
  items: ReadonlyArray<UserNotification>,
  now: Date = new Date(),
): NotificationGroup[] {
  const buckets = new Map<DateBand, UserNotification[]>();
  for (const item of items) {
    const band = dateBand(item.createdAt, now);
    const bucket = buckets.get(band);
    if (bucket) bucket.push(item);
    else buckets.set(band, [item]);
  }
  const result: NotificationGroup[] = [];
  for (const band of DATE_BANDS) {
    const list = buckets.get(band);
    if (list && list.length > 0) {
      result.push({ band, items: [...list].sort((a, b) => Number(a.read) - Number(b.read)) });
    }
  }
  return result;
}

/** Returns a `{ key: count }` map of type counts derived from the loaded
 * page. Used to render chip badges. Pure.
 */
export function countByType(items: ReadonlyArray<UserNotification>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const n of items) {
    out[n.type] = (out[n.type] ?? 0) + 1;
  }
  return out;
}
