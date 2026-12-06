import { isIndexableObject } from "@/lib/data/http/object-guards";
import type { SaleStaffRead, SaleStaffStateFacts } from "@auction/domain";
import type { AtgAuctionType, AtgRemoteStatus, SaleStatus } from "@auction/types";

const SALE_STATUSES: readonly SaleStatus[] = ["draft", "scheduled", "active", "ended", "cancelled"];
const REMOTE_STATUSES: readonly AtgRemoteStatus[] = [
  "pending",
  "created",
  "approved",
  "published",
  "closed",
];
const OTHER_PLATFORMS = ["lax", "free", "cancelled"] as const;

function oneOf<T extends string>(options: readonly T[], value: unknown): T | undefined {
  return options.find((option) => option === value);
}

function instant(value: unknown): string | null | undefined {
  if (value === null) return null;
  if (typeof value !== "string" || Number.isNaN(new Date(value).getTime())) return undefined;
  return value;
}

function count(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : undefined;
}

function flag(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

/** A flag ATG may not have answered yet: null means "not read", never false. */
function readFlag(value: unknown): boolean | null | undefined {
  return value === null ? null : flag(value);
}

/** Keeps a field only when the API sent a usable value, so a missing one never reads as false or 0. */
function present<K extends string, V>(key: K, value: V | undefined): { [P in K]?: V } {
  return (value === undefined ? {} : { [key]: value }) as { [P in K]?: V };
}

function parseFacts(raw: Record<string, unknown>): SaleStaffStateFacts | null {
  const status = oneOf(SALE_STATUSES, raw.status);
  const startTime = instant(raw.startTime);
  const endTime = instant(raw.endTime);
  const syncEnabled = flag(raw.atgSyncEnabled);
  if (!status || !startTime || !endTime || syncEnabled === undefined) return null;
  const base = {
    status,
    startTime,
    endTime,
    atgSyncEnabled: syncEnabled,
    ...present("roomPaused", flag(raw.roomPaused)),
    ...present("atgLinked", flag(raw.atgLinked)),
    ...present("atgApprovedAt", instant(raw.atgApprovedAt)),
    ...present("atgClosedAt", instant(raw.atgClosedAt)),
    ...present("atgPublishedAt", instant(raw.atgPublishedAt)),
    ...present("atgLastPolledAt", instant(raw.atgLastPolledAt)),
    ...present("atgHasSyncError", flag(raw.atgHasSyncError)),
    ...present("atgBiddingClosed", flag(raw.atgBiddingClosed)),
    ...present("atgLotCount", count(raw.atgLotCount)),
    ...present("atgEndedLotCount", count(raw.atgEndedLotCount)),
    ...present("atgSoldLotCount", count(raw.atgSoldLotCount)),
    ...present("atgRemoteCheckedAt", instant(raw.atgRemoteCheckedAt)),
    ...present("atgRemotePublished", readFlag(raw.atgRemotePublished)),
    ...present("atgRemoteMissingAt", instant(raw.atgRemoteMissingAt)),
    ...present("atgRemoteStartsAt", instant(raw.atgRemoteStartsAt)),
    ...present("atgRemoteEndsAt", instant(raw.atgRemoteEndsAt)),
  };
  const remote = raw.atgRemoteStatus === null ? null : oneOf(REMOTE_STATUSES, raw.atgRemoteStatus);
  if (raw.sellingPlatform === "atg") {
    // An owned sale must say where its auction stands; without it nothing can be read of it.
    if (remote !== "published" && remote !== "closed") return null;
    return { ...base, sellingPlatform: "atg", atgRemoteStatus: remote };
  }
  const platform = oneOf(OTHER_PLATFORMS, raw.sellingPlatform);
  return {
    ...base,
    ...present("sellingPlatform", platform),
    ...(remote !== undefined ? { atgRemoteStatus: remote } : {}),
  };
}

/**
 * The staff state facts of one list row, read strictly. A row whose facts cannot be read has
 * none, and the list falls back to the sale's stored status rather than guessing; that is logged
 * with the sale's id, so a stuck read shows up. Facts the API did not send are not an error.
 */
export function parseSaleStaffRead(raw: unknown, saleId?: unknown): SaleStaffRead | undefined {
  if (raw === undefined || raw === null) return undefined;
  const read = readStaff(raw);
  if (!read) {
    console.warn(
      `[sale staff state] Unreadable facts for sale ${typeof saleId === "string" ? saleId : "(unknown)"}; showing the stored status.`,
    );
  }
  return read;
}

function readStaff(raw: unknown): SaleStaffRead | undefined {
  if (!isIndexableObject(raw) || !isIndexableObject(raw.state)) return undefined;
  const state = parseFacts(raw.state);
  if (!state) return undefined;
  const atgAuctionType: AtgAuctionType | null =
    raw.atgAuctionType === "Timed" || raw.atgAuctionType === "Live" ? raw.atgAuctionType : null;
  return { state, atgAuctionType };
}
