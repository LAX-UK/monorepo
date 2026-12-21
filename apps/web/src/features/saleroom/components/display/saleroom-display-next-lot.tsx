"use client";

import { formatDisplayEstimate } from "@/features/saleroom/lib/display-bid-ticks";
import type { SaleroomDisplayNextLot } from "@auction/types";
import { MediaPlaceholder } from "@auction/ui/components/media-placeholder";
import { PLACEHOLDER_LABELS } from "@auction/ui/components/media-placeholder-labels";
import { useImageFailed } from "@auction/ui/hooks/use-image-failed";

type Props = {
  nextLot: SaleroomDisplayNextLot;
  /** compact = under current lot image on projector; default = transition / between-lots preview */
  variant?: "compact" | "default";
};

function NextLotImage({ imageUrl, title }: { imageUrl: string | null; title: string }) {
  const { failed, ref, onError } = useImageFailed(imageUrl);

  if (!imageUrl || failed) {
    return <MediaPlaceholder tone="dark" label={PLACEHOLDER_LABELS.roomDisplay} title={title} />;
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={ref}
      src={imageUrl}
      // alt: the next lot's title is printed beside the picture
      alt=""
      className="h-full w-full object-cover"
      onError={onError}
    />
  );
}

export function SaleroomDisplayNextLotCard({ nextLot, variant = "default" }: Props) {
  const estimateLabel = formatDisplayEstimate(nextLot.estimate);
  const compact = variant === "compact";

  return (
    <section
      className={
        compact
          ? "rounded-xl border border-lax-display-line-10 bg-lax-display-panel-70 px-4 py-3"
          : "rounded-2xl border border-lax-display-line-10 bg-lax-display-panel-50 p-5"
      }
    >
      <p
        className={
          compact ? "text-[10px] text-lax-display-fg-40" : "text-xs text-lax-display-fg-45"
        }
      >
        Up next
      </p>
      <div className={`flex items-center gap-3 ${compact ? "mt-2" : "mt-4 gap-4"}`}>
        <div
          className={
            compact
              ? "relative h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-lax-display-thumb"
              : "relative h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-lax-display-thumb"
          }
        >
          <NextLotImage imageUrl={nextLot.imageUrl ?? null} title={nextLot.title} />
        </div>
        <div className="min-w-0 flex-1">
          <p
            className={
              compact ? "text-xs text-lax-display-fg-45" : "text-sm text-lax-display-fg-50"
            }
          >
            Lot {nextLot.lotNumber}
          </p>
          <p
            className={
              compact
                ? "line-clamp-1 text-base font-semibold leading-snug text-lax-display-fg-85"
                : "line-clamp-2 text-xl font-semibold leading-snug text-lax-display-fg-90"
            }
          >
            {nextLot.title}
          </p>
          {estimateLabel ? (
            <p className={`text-lax-display-fg-50 ${compact ? "mt-0.5 text-xs" : "mt-1 text-sm"}`}>
              Est. {estimateLabel}
            </p>
          ) : null}
        </div>
      </div>
    </section>
  );
}
