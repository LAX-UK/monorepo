"use client";

import { MarketingCountdownPanel } from "@/components/marketing/marketing-countdown-panel";
import { resolveHeroCountdownEnd } from "@/components/sections/saleroom/hero/saleroom-hero-copy";
import type { SaleHeroVM } from "@/components/sections/saleroom/view-models";
import { opensLine } from "@/lib/time/opens-line";
import { useCountdownTick } from "@/lib/time/use-clock";
import { formatWhen } from "@auction/datetime";

type Props = {
  hero: SaleHeroVM;
};

/** When the preview opens, by the time rule; the date until the clock is known. */
function PreviewLine({ iso, zone }: { iso: string; zone: string }) {
  const target = new Date(iso);
  const nowMs = useCountdownTick([target.getTime()], { surface: "card" });
  const line =
    nowMs != null
      ? opensLine(target, new Date(nowMs), "Preview opens", zone)
      : { label: "Preview opens", value: formatWhen(target, zone, new Date()) };
  return (
    <p className="font-body text-base text-on-surface">
      <span className="text-on-surface-variant">{line.label} </span>
      <span className="tabular-nums" suppressHydrationWarning>
        {line.value}
      </span>
    </p>
  );
}

export function SaleroomHeroTimingBlock({ hero }: Props) {
  // A sale run on ATG shows no LAX clock: when it opens and closes is on LAX Auctions.
  if (hero.external) return null;
  const countdownEnd = resolveHeroCountdownEnd(hero);
  const hasRelativeLines = hero.previewOpensIso != null || countdownEnd != null;

  if (!hasRelativeLines) return null;

  const isActive = hero.status === "active";
  const countdownLabel = isActive ? "Closes in" : "Opens in";

  return (
    <fieldset className="fade-up-d3 m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
      <legend className="sr-only">Sale schedule</legend>
      {hero.previewOpensIso ? (
        <PreviewLine iso={hero.previewOpensIso} zone={hero.timeZone} />
      ) : null}
      {countdownEnd ? (
        <MarketingCountdownPanel
          label={countdownLabel}
          endIso={countdownEnd}
          showLiveDot={isActive}
          className="pt-1"
          status={hero.status}
          closeSpec={{
            firstCloseAt: countdownEnd,
            zone: hero.timeZone,
            deliveryMode: hero.deliveryMode,
            inRoomNow: hero.inRoomNow === true,
            external: false,
          }}
          endTime={hero.endTime ?? countdownEnd}
        />
      ) : null}
    </fieldset>
  );
}
