"use client";

import { Button } from "@auction/ui/lax";
import { cn } from "@auction/ui/lib/utils";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { SlideThumb } from "./slides/slide-thumb.js";
import { VIEWER_COPY, stripButtonName } from "./viewer-copy.js";
import type { ViewerSlide } from "./viewer-types.js";

export type ViewerStripProps = {
  slides: readonly ViewerSlide[];
  index: number;
  onSelect: (index: number) => void;
};

/** Where a key moves the strip's focus, or null for a key the strip does not answer. */
function targetIndex(key: string, from: number, count: number): number | null {
  switch (key) {
    case "ArrowLeft":
      return (from - 1 + count) % count;
    case "ArrowRight":
      return (from + 1) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

function Thumb({
  slide,
  position,
  count,
  current,
  tabbable,
  onSelect,
  onFocus,
}: {
  slide: ViewerSlide;
  position: number;
  count: number;
  current: boolean;
  tabbable: boolean;
  onSelect: () => void;
  onFocus: () => void;
}) {
  return (
    <li className="shrink-0">
      <Button
        variant="ghost"
        aria-label={stripButtonName(slide, position, count)}
        aria-current={current ? "true" : undefined}
        tabIndex={tabbable ? 0 : -1}
        data-viewer-thumb=""
        onClick={onSelect}
        onFocus={onFocus}
        className={cn(
          "size-12 overflow-hidden rounded-lax-control bg-lax-sunken p-0",
          current && "shadow-[0_0_0_2px_var(--lax-canvas),0_0_0_4px_var(--lax-fg)]",
        )}
      >
        <SlideThumb slide={slide} />
      </Button>
    </li>
  );
}

/**
 * The strip of 48px thumbnails: a list of buttons named "Image 2 of 5", the one on show marked
 * `aria-current` and ringed in ink. It is one tab stop, and the arrow, Home and End keys move
 * within it (it answers those keys itself, so the viewer does not also change the picture). It
 * scrolls sideways when the thumbnails outgrow the screen.
 */
export function ViewerStrip({ slides, index, onSelect }: ViewerStripProps) {
  const [focused, setFocused] = useState(index);
  const list = useRef<HTMLUListElement | null>(null);

  // The tab stop follows the picture on show.
  useEffect(() => setFocused(index), [index]);
  useEffect(() => {
    const thumbs = list.current?.querySelectorAll<HTMLElement>("[data-viewer-thumb]");
    thumbs?.[index]?.scrollIntoView?.({ inline: "center", block: "nearest" });
  }, [index]);

  const onKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const next = targetIndex(event.key, focused, slides.length);
    if (next === null) return;
    event.preventDefault();
    event.stopPropagation();
    setFocused(next);
    list.current?.querySelectorAll<HTMLElement>("[data-viewer-thumb]")[next]?.focus();
  };

  return (
    <div data-viewer-strip="" className="max-w-full overflow-x-auto px-4 py-1 md:px-0">
      <ul
        ref={list}
        aria-label={VIEWER_COPY.stripLabel}
        onKeyDown={onKeyDown}
        className="mx-auto flex w-max gap-2 p-1"
      >
        {slides.map((slide, position) => (
          <Thumb
            // The list never reorders while it is on screen, so the position is its identity.
            // biome-ignore lint/suspicious/noArrayIndexKey: see above.
            key={position}
            slide={slide}
            position={position}
            count={slides.length}
            current={position === index}
            tabbable={position === focused}
            onSelect={() => onSelect(position)}
            onFocus={() => setFocused(position)}
          />
        ))}
      </ul>
    </div>
  );
}
