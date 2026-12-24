/**
 * Rules for the "closing soon" email. The in-app alert goes out about an hour before a timed lot
 * closes; the email is built later, from the lot as it is then, and these rules decide whether it
 * should still go and which lots share one email.
 */

const MINUTE = 60_000;

/** The most lots one email lists; any others are counted ("and 2 more"). */
export const CLOSING_SOON_LIST_MAX = 5;

/**
 * The email still says "about an hour" up to this long before the close. A lot a late bid pushed
 * further out is skipped for now and picked up again at its new one-hour mark.
 */
export const CLOSING_SOON_MAX_LEAD_MS = 70 * MINUTE;

export type ClosingSoonSkipReason =
  /** A live saleroom lot, or a lot with no planned close: its end is decided in the room. */
  | "not_timed"
  /** Withdrawn, cancelled, voided, or not open for bids. */
  | "lot_not_open"
  /** The lot has already ended: never sent late. */
  | "already_ended"
  /** The sale is cancelled, ended or otherwise not running. */
  | "sale_not_running"
  /** The person's own "hour before close" reminder on the lot will send its email. */
  | "own_reminder"
  /** A late bid moved the close more than an hour away. */
  | "extended_out_of_window"
  /** Already sent to this person, alone or in a list. */
  | "already_sent"
  /** Listed in another lot's email in the same run. */
  | "grouped"
  /** The person muted the account the alert is about; the dispatcher silences it. */
  | "muted";

export type ClosingSoonLotFacts = {
  status: "draft" | "scheduled" | "active" | "ended" | "cancelled" | "voided";
  /** The planned close. */
  endTime: Date | null;
  /** Set when a late bid extended the close. */
  extendedUntil?: Date | null | undefined;
  /** The lot is in a saleroom (onsite or hybrid) sale, or is room-only. */
  inRoom: boolean;
  /** The lot's sale is running (not cancelled or ended); true for a lot with no sale. */
  saleRunning: boolean;
  /**
   * The person has an "hour before close" reminder on the lot, sent or still pending, and that
   * reminder's email will actually be sent (its email switch is on and no mute silences it).
   */
  hasHourReminder: boolean;
  /** An email for this lot and person has already gone. */
  alreadySent: boolean;
};

/** The close that counts now: the extension when a late bid moved it later. */
export function closingSoonCloseAt(
  lot: Pick<ClosingSoonLotFacts, "endTime" | "extendedUntil">,
): Date | null {
  if (!lot.endTime) return null;
  const extended = lot.extendedUntil;
  return extended && extended.getTime() > lot.endTime.getTime() ? extended : lot.endTime;
}

/** Why the email should not go for this lot and person now, or `null` when it should. */
export function closingSoonSkipReason(
  lot: ClosingSoonLotFacts,
  now: Date,
): ClosingSoonSkipReason | null {
  const closeAt = closingSoonCloseAt(lot);
  if (lot.inRoom || !closeAt) return "not_timed";
  if (lot.status === "ended") return "already_ended";
  if (lot.status !== "active") return "lot_not_open";
  if (!lot.saleRunning) return "sale_not_running";
  const remaining = closeAt.getTime() - now.getTime();
  if (remaining <= 0) return "already_ended";
  if (lot.alreadySent) return "already_sent";
  if (lot.hasHourReminder) return "own_reminder";
  if (remaining > CLOSING_SOON_MAX_LEAD_MS) return "extended_out_of_window";
  return null;
}

export type ClosingSoonStandingKind = "leading" | "outbid" | "not_bid";

/** Where the person stands on the lot now: leading, outbid, or has not bid. */
export function closingSoonStanding(input: {
  hasBid: boolean;
  leads: boolean;
}): ClosingSoonStandingKind {
  if (!input.hasBid) return "not_bid";
  return input.leads ? "leading" : "outbid";
}

export type ClosingSoonGroup<T> = {
  /** Soonest close first, at most `CLOSING_SOON_LIST_MAX`. */
  listed: T[];
  /** Further lots in the run, counted rather than listed. */
  moreCount: number;
  /** The lots counted in `moreCount`, so a caller can record them as covered. */
  more: T[];
};

/** Orders a person's lots by close and splits them into the listed ones and the "more" count. */
export function groupClosingSoonLots<T extends { closeAt: Date }>(
  lots: readonly T[],
): ClosingSoonGroup<T> {
  const sorted = [...lots].sort((a, b) => a.closeAt.getTime() - b.closeAt.getTime());
  return {
    listed: sorted.slice(0, CLOSING_SOON_LIST_MAX),
    moreCount: Math.max(0, sorted.length - CLOSING_SOON_LIST_MAX),
    more: sorted.slice(CLOSING_SOON_LIST_MAX),
  };
}

/** The key that makes the email once-only for one lot and person. */
export function closingSoonEmailKey(lotId: string, userId: string): string {
  return `ending_soon_email:${lotId}:${userId}`;
}

/**
 * The lots one person is alerted about in a run, soonest close first (ties by id), so every row
 * for the person agrees on which of them leads the shared email.
 */
export function closingSoonRunLotIds(
  entries: readonly { lotId: string; closeAt: Date }[],
): string[] {
  return [...entries]
    .sort((a, b) => a.closeAt.getTime() - b.closeAt.getTime() || a.lotId.localeCompare(b.lotId))
    .map((e) => e.lotId);
}

/** One person's lots in a run, and the account each alert is about (null for a watcher). */
export type ClosingSoonRun = {
  /** Soonest close first, ties by id. */
  runLotIds: string[];
  /** The account each lot's alert is for; the planner needs it to apply the person's mutes. */
  accountByLot: Record<string, string | null>;
};

/**
 * Groups the lots staged in one run into a run per person: which lots they are alerted about and
 * the account of each alert. `recipients` maps each person to the account of their alert on the
 * lot, or null for a watcher who has not bid.
 */
export function groupClosingSoonRuns(
  staged: readonly {
    lotId: string;
    closeAt: Date;
    recipients: ReadonlyMap<string, string | null>;
  }[],
): Map<string, ClosingSoonRun> {
  const entries = new Map<string, { lotId: string; closeAt: Date }[]>();
  const accounts = new Map<string, Record<string, string | null>>();
  for (const { lotId, closeAt, recipients } of staged) {
    for (const [userId, account] of recipients) {
      entries.set(userId, [...(entries.get(userId) ?? []), { lotId, closeAt }]);
      accounts.set(userId, { ...(accounts.get(userId) ?? {}), [lotId]: account });
    }
  }
  return new Map(
    [...entries].map(([userId, list]) => [
      userId,
      { runLotIds: closingSoonRunLotIds(list), accountByLot: accounts.get(userId) ?? {} },
    ]),
  );
}

/**
 * Stages the ending-soon rows of one pass, the same way wherever it runs. Lots first, then rows: a
 * person with several lots closing in this pass gets each row marked with the whole list, so the
 * closing-soon email can list them together. A lot already handled in the last hours is skipped
 * (`claimLot` is the once-per-lot guard). Bidders get the row for their account; watchers who have
 * not bid get the watcher row (`account` is undefined for them).
 */
export async function stageClosingSoonRows<L extends { id: string; endTime: Date }>(input: {
  lots: readonly L[];
  /** True the first time a lot is seen in the guard window; false when it was already handled. */
  claimLot: (lot: L) => Promise<boolean>;
  /** Everyone alerted for the lot: bidders with their account, and watchers. */
  audienceOf: (lot: L) => Promise<{ bidderAccounts: Map<string, string>; watchers: string[] }>;
  stageRow: (row: {
    lot: L;
    userId: string;
    /** The account the person bid through; undefined for a watcher who has not bid. */
    account: string | undefined;
    closingSoon: ClosingSoonRun;
  }) => Promise<void>;
}): Promise<void> {
  const staged: {
    lot: L;
    accounts: Map<string, string>;
    recipients: Map<string, string | null>;
  }[] = [];
  for (const lot of input.lots) {
    if (!(await input.claimLot(lot))) continue;
    const { bidderAccounts, watchers } = await input.audienceOf(lot);
    // Bidders first (with their account), then watchers who have not bid.
    const recipients = new Map<string, string | null>(bidderAccounts);
    for (const uid of watchers) if (!recipients.has(uid)) recipients.set(uid, null);
    staged.push({ lot, accounts: bidderAccounts, recipients });
  }
  const runs = groupClosingSoonRuns(
    staged.map(({ lot, recipients }) => ({ lotId: lot.id, closeAt: lot.endTime, recipients })),
  );
  for (const { lot, accounts, recipients } of staged) {
    for (const userId of recipients.keys()) {
      await input.stageRow({
        lot,
        userId,
        account: accounts.get(userId),
        closingSoon: runs.get(userId) ?? { runLotIds: [lot.id], accountByLot: {} },
      });
    }
  }
}

/** The one claim a person's run takes, so exactly one row of the run sends the shared email. */
export function closingSoonRunClaimKey(userId: string, runLotIds: readonly string[]): string {
  const sorted = [...runLotIds].sort();
  return `closing_soon_run:${userId}:${sorted.length}:${fnv1a64(JSON.stringify(sorted))}`;
}

/** A small, dependency-free 64-bit FNV-1a hash (hex), so the claim key stays short for any run size. */
function fnv1a64(text: string): string {
  const mask = (1n << 64n) - 1n;
  let hash = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(text)) {
    hash = ((hash ^ BigInt(byte)) * 0x100000001b3n) & mask;
  }
  return hash.toString(16).padStart(16, "0");
}
