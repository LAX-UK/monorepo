import { lotQuickLookFromEditorsPick } from "@/components/marketing/lot-quick-look/mappers";
import { MarketingLotOverlayActions } from "@/components/marketing/lot-quick-look/marketing-lot-overlay-actions";
import { LotViewTransitionLink } from "@/components/marketing/lot-view-transition-link";
import { MarketingLotTile } from "@/components/marketing/marketing-lot-tile";
import type { EditorsPickLotCardVM } from "@/components/sections/home/home-view-models";
import { HOME_LOT_TILE_SLOTS } from "@/lib/media/overlay-slot-presets";
import { cn } from "@auction/ui";
import { Button } from "@auction/ui/components/button";

type Props = {
  lot: EditorsPickLotCardVM;
  isAuthenticated: boolean;
  watchedLotIds: readonly string[];
  loginNextPath?: string;
};

/** Presentational tile for the home “Editor’s Picks” strip (Figma). */
export function EditorsPickMarketingCard({
  lot,
  isAuthenticated,
  watchedLotIds,
  loginNextPath = "/",
}: Props) {
  const initialWatching = watchedLotIds.includes(lot.id);

  return (
    <MarketingLotTile
      lotId={lot.id}
      href={lot.href}
      linkAriaLabel={`${lot.title} — view artwork`}
      imageUrl={lot.imageUrl}
      imageAlt={lot.imageAlt}
      sizes="280px"
      articleClassName="h-full"
      adaptiveMedia={{
        src: lot.imageUrl,
        objectFit: "cover",
        slots: HOME_LOT_TILE_SLOTS,
        alt: lot.imageAlt,
        sizes: "280px",
        label: "Lot artwork",
      }}
      cornerAction={
        <MarketingLotOverlayActions
          lotId={lot.id}
          lotTitle={lot.title}
          initialWatching={initialWatching}
          watchable={!lot.atgLine}
          isAuthenticated={isAuthenticated}
          loginNextPath={loginNextPath}
          vm={lotQuickLookFromEditorsPick(lot)}
          quickLookOptions={{
            isAuthenticated,
            watchedLotIds,
            loginNextPath,
          }}
        />
      }
      belowImage={
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <LotViewTransitionLink
              lotId={lot.id}
              href={lot.href}
              className="line-clamp-2 min-h-12 font-headline text-[20px] font-semibold leading-6 text-on-surface underline-offset-2 hover:underline"
            >
              {lot.title}
            </LotViewTransitionLink>
            <p className="line-clamp-1 min-h-4 font-body text-sm font-light leading-4 text-on-surface-variant">
              {lot.artistName}
            </p>
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <span className="font-body text-xs font-normal leading-4 text-on-surface-variant">
              {lot.estimateLabel}
            </span>
            <span
              className={cn(
                "line-clamp-1 font-body text-sm",
                // Matches the Upcoming lots strip; lots LAX runs keep their established weight.
                lot.atgLine
                  ? "font-semibold leading-6 text-on-surface"
                  : "font-medium leading-4 text-on-surface-variant",
              )}
            >
              {lot.estimateValue}
            </span>
          </div>
          {lot.atgLine ? (
            <div className="flex min-w-0 flex-col gap-1">
              <span className="font-body text-xs font-normal leading-4 text-on-surface-variant">
                {lot.atgLine.label}
              </span>
              <span className="line-clamp-1 font-body text-sm font-medium leading-6 text-on-surface-variant">
                {lot.atgLine.value}
              </span>
            </div>
          ) : null}
          <Button
            variant="outline"
            asChild
            className="mt-auto h-11 w-full rounded border-outline-variant text-base font-semibold tracking-[0.05em] text-on-surface"
          >
            <LotViewTransitionLink lotId={lot.id} href={lot.href}>
              {lot.atgLine ? "View lot" : "View Lot"}
            </LotViewTransitionLink>
          </Button>
        </div>
      }
    />
  );
}
