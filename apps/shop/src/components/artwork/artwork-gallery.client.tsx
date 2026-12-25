"use client";

import { useFramedPreview } from "@/components/artwork/artwork-framing-context.client";
import { ArtworkScaleFigure } from "@/components/artwork/artwork-scale-figure";
import {
  type ArtworkViewerCaptionInput,
  toViewerCaption,
  toViewerSlides,
} from "@/components/artwork/artwork-viewer-slides";
import { ShopMediaImage } from "@/components/media/shop-media-image";
import { FRAMING_COPY } from "@/content/framing-copy";
import type { ArtworkGalleryVm } from "@/lib/artwork/artwork-product-page.vm";
import { SHOP_MEDIA_LABELS } from "@/lib/media/shop-media-labels";
import {
  MarketingCarouselNextIcon,
  MarketingCarouselPreviousIcon,
  MarketingExpandIcon,
  MarketingRulerIcon,
} from "@auction/marketing-ui";
import {
  ArtworkViewerLazy,
  preloadArtworkViewer,
  useArtworkViewer,
} from "@auction/marketing-ui/artwork-viewer";
import { cn } from "@auction/ui";
import { Button } from "@auction/ui/lax/button";
import { type KeyboardEvent, type PointerEvent, useMemo, useRef, useState } from "react";

const SWIPE_THRESHOLD_PX = 48;

/** The views of a work, in order: the whole, then each detail, then the size drawn to scale. */
const VIEW_LABELS = { whole: "Whole view", detail: "Detail view", scale: "To scale" } as const;

type Slide = { kind: "image"; imageIndex: number } | { kind: "missing" } | { kind: "scale" };

/**
 * The edition stage: the work whole on the paper mat, uncropped, then each detail photograph, then
 * the size drawn to scale beside a figure when the size is known. A view with no image is left out.
 * A row of thumbnails under the stage chooses the view (arrow keys move between them) and shows
 * only when there is more than one view; the stage swipes on touch; a photograph opens full
 * screen with zoom.
 */
export function ArtworkGallery({
  title,
  gallery,
  caption,
}: {
  title: string;
  gallery: ArtworkGalleryVm;
  /** Maker, year and print details for the viewer's caption; the title alone when left out. */
  caption?: Omit<ArtworkViewerCaptionInput, "title">;
}) {
  const slides: Slide[] = [
    // A work with no photograph still has a whole view: the hatch on the mat.
    ...(gallery.images.length === 0
      ? [{ kind: "missing" as const }]
      : gallery.images.map((_, imageIndex) => ({ kind: "image" as const, imageIndex }))),
    ...(gallery.scale ? [{ kind: "scale" as const }] : []),
  ];
  const [active, setActive] = useState(0);
  const viewer = useArtworkViewer();
  const viewerSlides = useMemo(() => toViewerSlides(gallery.images), [gallery.images]);
  const viewerCaption = useMemo(() => toViewerCaption({ title, ...caption }), [title, caption]);
  const thumbRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const slide = slides[active] ?? slides[0];
  const framedFrame = useFramedPreview();
  const count = slides.length;
  const primaryImageUrl = gallery.images[0]?.url ?? null;

  const select = (index: number) => setActive((index + count) % count);
  // Starts loading the viewer when someone reaches for a picture or its button.
  const viewerIntent = {
    onPointerEnter: () => void preloadArtworkViewer(),
    onFocus: () => void preloadArtworkViewer(),
    onTouchStart: () => void preloadArtworkViewer(),
  };

  function onThumbKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? index + 1
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? index - 1
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? count - 1
              : null;
    if (next === null) return;
    event.preventDefault();
    const target = (next + count) % count;
    select(target);
    thumbRefs.current[target]?.focus();
  }

  function onStagePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse") return;
    swipe.current = { x: event.clientX, y: event.clientY };
  }

  function onStagePointerUp(event: PointerEvent<HTMLDivElement>) {
    const start = swipe.current;
    swipe.current = null;
    if (!start || count < 2) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) > SWIPE_THRESHOLD_PX && Math.abs(dx) > Math.abs(dy)) {
      select(active + (dx < 0 ? 1 : -1));
    }
  }

  if (!slide) {
    return (
      <div className="shop-gallery">
        <div className="shop-gallery__stage marketing-work-mat">
          <ShopMediaImage
            src={null}
            alt={gallery.alt}
            label={SHOP_MEDIA_LABELS.artwork}
            className="absolute inset-0 size-full"
          />
        </div>
      </div>
    );
  }

  const activeImage = slide.kind === "image" ? gallery.images[slide.imageIndex] : undefined;
  // The frame is drawn round the whole view only; detail photographs show the print itself.
  const framedWhole = slide.kind === "image" && slide.imageIndex === 0;
  const slideLabel = (item: Slide) => {
    if (item.kind === "scale") return VIEW_LABELS.scale;
    if (item.kind === "missing") return VIEW_LABELS.whole;
    if (item.imageIndex === 0) return VIEW_LABELS.whole;
    return gallery.images.length > 2
      ? `${VIEW_LABELS.detail} ${item.imageIndex}`
      : VIEW_LABELS.detail;
  };

  return (
    <section className="shop-gallery" aria-label={`Images of ${title}`}>
      <div
        className="shop-gallery__stage marketing-work-mat"
        data-kind={slide.kind}
        onPointerDown={onStagePointerDown}
        onPointerUp={onStagePointerUp}
        onPointerCancel={() => {
          swipe.current = null;
        }}
        {...viewerIntent}
      >
        {activeImage ? (
          <div
            className="shop-gallery__mat"
            {...(framedWhole && framedFrame ? { "data-frame": framedFrame } : {})}
          >
            <ShopMediaImage
              key={activeImage.url}
              src={activeImage.url}
              alt={activeImage.alt}
              label={SHOP_MEDIA_LABELS.artwork}
              sizes="(min-width: 64rem) 58vw, 100vw"
              priority={active === 0}
              blurDataURL={activeImage.blurDataUrl}
              plate={activeImage.plate}
              className="absolute inset-0 size-full"
              imgClassName="object-contain"
            />
          </div>
        ) : slide.kind === "scale" && gallery.scale ? (
          <ArtworkScaleFigure scale={gallery.scale} imageUrl={primaryImageUrl} />
        ) : (
          <ShopMediaImage
            src={null}
            alt={gallery.alt}
            label={SHOP_MEDIA_LABELS.artwork}
            className="absolute inset-0 size-full"
          />
        )}

        {activeImage ? (
          <Button
            type="button"
            variant="ghost"
            className="shop-gallery__control shop-gallery__expand shop-focus-ring"
            aria-label="View larger"
            aria-haspopup="dialog"
            onClick={(event) =>
              viewer.open(
                slide.kind === "image" ? slide.imageIndex : 0,
                event.currentTarget.closest(".shop-gallery__stage")?.querySelector("img"),
                event.currentTarget,
              )
            }
          >
            <MarketingExpandIcon />
          </Button>
        ) : null}

        {count > 1 ? (
          <div className="shop-gallery__arrows">
            <Button
              type="button"
              variant="ghost"
              className="shop-gallery__control shop-focus-ring"
              aria-label="Previous image"
              onClick={() => select(active - 1)}
            >
              <MarketingCarouselPreviousIcon className="size-5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="shop-gallery__control shop-focus-ring"
              aria-label="Next image"
              onClick={() => select(active + 1)}
            >
              <MarketingCarouselNextIcon className="size-5" />
            </Button>
          </div>
        ) : null}
      </div>

      {framedWhole && framedFrame ? (
        <p className="shop-gallery__framed-note">{FRAMING_COPY.previewCaption}</p>
      ) : null}

      {count > 1 ? (
        <ul className="shop-gallery__thumbs" aria-label="Choose an image">
          {slides.map((item, index) => {
            const image = item.kind === "image" ? gallery.images[item.imageIndex] : undefined;
            const selected = index === active;
            return (
              <li key={image?.url ?? item.kind}>
                <Button
                  ref={(element) => {
                    thumbRefs.current[index] = element;
                  }}
                  type="button"
                  variant="ghost"
                  className={cn("shop-gallery__thumb shop-focus-ring", selected && "is-selected")}
                  aria-label={slideLabel(item)}
                  aria-current={selected ? "true" : undefined}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => select(index)}
                  onKeyDown={(event) => onThumbKeyDown(event, index)}
                >
                  {image ? (
                    <ShopMediaImage
                      src={image.url}
                      // alt: thumbnail inside a button already named by its view
                      alt=""
                      label={SHOP_MEDIA_LABELS.artwork}
                      sizes="4.5rem"
                      blurDataURL={image.blurDataUrl}
                      plate={image.plate}
                      className="absolute inset-0 size-full"
                      imgClassName="object-contain"
                    />
                  ) : item.kind === "missing" ? (
                    <ShopMediaImage
                      src={null}
                      // alt: stand-in for a view with no picture, inside a button named by its view
                      alt=""
                      label={SHOP_MEDIA_LABELS.artwork}
                      className="absolute inset-0 size-full"
                    />
                  ) : (
                    <span className="shop-gallery__thumb-scale">
                      <MarketingRulerIcon />
                      <span>{VIEW_LABELS.scale}</span>
                    </span>
                  )}
                </Button>
              </li>
            );
          })}
        </ul>
      ) : null}

      {gallery.images.length > 0 ? (
        <ArtworkViewerLazy
          {...viewer.viewerProps}
          // The viewer's picture and the page's stage move together: a change in either shows
          // the same photograph in the other.
          onIndexChange={(imageIndex) => {
            viewer.viewerProps.onIndexChange(imageIndex);
            setActive(imageIndex);
          }}
          slides={viewerSlides}
          caption={viewerCaption}
          label={title}
        />
      ) : null}
    </section>
  );
}
