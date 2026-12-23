"use client";

import { useClockTick } from "@auction/ui/clock";
import { coverTickText } from "./cover-clock.js";
import type { CoverTimeTick } from "./cover-types.js";
import { useSaleCloseLine } from "./use-sale-close-line.js";

const SECOND_MS = 1000;

const TEXT_CLASS = "font-medium tabular-nums";

/** A sale's close, worded and kept current by the domain rule; the server's text until it wakes. */
function SaleCloseText({
  text,
  tick,
}: {
  text: string;
  tick: Extract<CoverTimeTick, { close: unknown }>;
}) {
  const line = useSaleCloseLine(tick.close, text);
  return <span className={TEXT_CLASS}>{line?.text ?? text}</span>;
}

/** An opening that counts every second in the final hour: the clock goes where `{time}` stands. */
function CountingText({
  text,
  tick,
}: {
  text: string;
  tick: Extract<CoverTimeTick, { endsAt: string }>;
}) {
  const { endsAt, template } = tick;
  const end = Date.parse(endsAt);
  const counting = Number.isFinite(end) && Boolean(template);

  // Wakes once a second while there is something to count, and never otherwise.
  const now = useClockTick(
    (nowMs) => (counting && end > nowMs ? SECOND_MS - (nowMs % SECOND_MS) : null),
    { key: `${endsAt}|${template}` },
  );

  const shown = counting && now !== null ? coverTickText(template, end - now) : text;
  return <span className={TEXT_CLASS}>{shown}</span>;
}

/**
 * The cover's time line. Static text, except where the words change as time passes: a close,
 * worded by the domain close-line rule, and an opening in its final hour. Both start from the text
 * the server drew, so hydration matches, then take the time from the shared clock. Reduced motion
 * changes nothing here: the text is replaced in place and nothing is animated. Figures are tabular
 * so the line does not move as they change, and the text is not a live region, because a
 * second-by-second announcement would be noise.
 */
export function CoverTimeLine({ text, tick }: { text: string; tick?: CoverTimeTick | undefined }) {
  if (tick && "close" in tick) return <SaleCloseText text={text} tick={tick} />;
  if (tick) return <CountingText text={text} tick={tick} />;
  return <span className={TEXT_CLASS}>{text}</span>;
}
