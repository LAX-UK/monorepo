"use client";

import {
  ArtworkViewerLazy,
  preloadArtworkViewer,
  useArtworkViewer,
} from "@auction/marketing-ui/artwork-viewer";
import { Button } from "@auction/ui/lax/button";
import { useEffect, useMemo } from "react";
import { FIXTURE_CAPTION, FIXTURE_LABEL, type ViewerScenario, slidesFor } from "./fixtures";

/**
 * The artwork viewer on fixture pictures, for the browser tests and the screenshots. Each page
 * picture opens the viewer at its own place, growing from it; `autoOpen` opens it on load, with
 * no opener, for a state that is looked at rather than reached.
 */
export function ViewerFixture({
  scenario,
  autoOpen,
}: { scenario: ViewerScenario; autoOpen: boolean }) {
  const { open, viewerProps } = useArtworkViewer();
  const slides = useMemo(() => slidesFor(scenario), [scenario]);

  useEffect(() => {
    if (autoOpen) open(0, null);
  }, [autoOpen, open]);

  return (
    <>
      <ul className="flex flex-wrap gap-4" aria-label="Pictures">
        {slides.map((slide, position) => {
          const picture =
            slide.kind === "image" ? slide.src : slide.kind === "video" ? slide.poster : null;
          if (!picture) return null;
          return (
            <li key={`${slide.kind}-${picture}`}>
              <Button
                variant="ghost"
                className="h-auto p-0"
                type="button"
                data-testid={`page-picture-${position}`}
                aria-label={`View larger, picture ${position + 1}`}
                onPointerEnter={() => void preloadArtworkViewer()}
                onFocus={() => void preloadArtworkViewer()}
                onTouchStart={() => void preloadArtworkViewer()}
                onClick={(event) => open(position, event.currentTarget.querySelector("img"))}
              >
                <img
                  src={picture}
                  // alt: the button around it is named "View larger, picture N"
                  alt=""
                  width={240}
                  height={150}
                  className="h-[150px] w-[240px] object-cover"
                />
              </Button>
            </li>
          );
        })}
      </ul>
      <ArtworkViewerLazy
        {...viewerProps}
        slides={slides}
        caption={FIXTURE_CAPTION}
        label={FIXTURE_LABEL}
      />
    </>
  );
}
