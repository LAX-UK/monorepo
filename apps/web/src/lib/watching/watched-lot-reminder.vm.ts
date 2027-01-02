import { LONDON_TIME_ZONE, formatMoment } from "@auction/datetime";
import {
  WATCHED_LOT_REMINDER_KINDS,
  type WatchedLotReminderKind,
  isWatchedLotReminderKindOffered,
  watchedLotReminderDueAt,
} from "@auction/domain";
import { SALE_PLATFORM_WORDS } from "@auction/domain/sale-words";

/** A watched lot's reminder as the row and the dialog use it. */
export type WatchedLotReminderVm = { kind: WatchedLotReminderKind; note: string | null };

const OPTION_LABEL: Record<WatchedLotReminderKind, string> = {
  sale_start: "When the sale starts",
  day_before_close: "1 day before it closes",
  hour_before_close: "1 hour before it closes",
};

/** The same choices where a partner runs the bidding, and its lots close one by one. */
const PARTNER_OPTION_LABEL: Record<WatchedLotReminderKind, string> = {
  ...OPTION_LABEL,
  sale_start: "When bidding opens",
  day_before_close: "1 day before lots start closing",
};

/** Said under a partner-sale lot's choices: why there is no reminder nearer the close. */
export const PARTNER_REMINDER_NOTE = `Closing times on ${SALE_PLATFORM_WORDS.atg.name} can move with late bids, so we remind you a day ahead.`;

/** "reminder 1 day before", for the row's meta line. */
const ROW_LABEL: Record<WatchedLotReminderKind, string> = {
  sale_start: "reminder when it opens",
  day_before_close: "reminder 1 day before",
  hour_before_close: "reminder 1 hour before",
};

export function reminderRowLabel(reminder: WatchedLotReminderVm | null): string | null {
  return reminder ? ROW_LABEL[reminder.kind] : null;
}

export type ReminderOption = {
  value: WatchedLotReminderKind;
  label: string;
  /** When it would arrive, in UK time: "Tomorrow 17:00", "26 Nov 18:00". */
  description: string;
  disabledReason?: string;
};

/**
 * The reminder times for a lot, each with when it would arrive. One whose moment has passed
 * (the sale already started, less than a day left) can't be chosen, and says so.
 */
export function reminderOptions(
  lot: { startsAt: number; closesAt: number; biddingElsewhere?: boolean },
  now: Date,
): ReminderOption[] {
  const times = { startTime: new Date(lot.startsAt), endTime: new Date(lot.closesAt) };
  const venue = { biddingElsewhere: lot.biddingElsewhere ?? false };
  const labels = venue.biddingElsewhere ? PARTNER_OPTION_LABEL : OPTION_LABEL;
  const offered = WATCHED_LOT_REMINDER_KINDS.filter((kind) =>
    isWatchedLotReminderKindOffered(kind, venue),
  );
  return offered.map((kind) => {
    const due = watchedLotReminderDueAt(kind, times);
    const passed = !due || due.getTime() <= now.getTime();
    // UK time, as the row says when the lot closes.
    const when = due ? formatMoment(due, LONDON_TIME_ZONE, now) : "";
    return {
      value: kind,
      label: labels[kind],
      description: when,
      ...(passed
        ? {
            disabledReason: kind === "sale_start" ? "The sale has started" : "That time has passed",
          }
        : {}),
    };
  });
}

/** The first time still to come, for a new reminder; `null` when none is left. */
export function defaultReminderKind(
  options: readonly ReminderOption[],
): WatchedLotReminderKind | null {
  const open = options.filter((option) => !option.disabledReason);
  return (open.find((o) => o.value === "day_before_close") ?? open[0])?.value ?? null;
}
