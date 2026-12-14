import type { ViewerCaption, ViewerSlide } from "./viewer-types.js";

/** Every word the viewer says, in one place. Sentence case; sizes read height × width. */
export const VIEWER_COPY = {
  close: "Close",
  zoomIn: "Zoom in",
  fitToScreen: "Fit to screen",
  fullScreen: "Full screen",
  exitFullScreen: "Exit full screen",
  previous: "Previous image",
  next: "Next image",
  wall: "See it on a wall",
  backToPicture: "Back to the picture",
  zoomedAnnouncement: "Zoomed in. Drag or use the arrow keys to look around.",
  fittedAnnouncement: "Fitted to screen.",
  fullSize: "This picture is already shown at its full size.",
  failed: "This picture could not load.",
  retry: "Try again",
  offline: "You're offline. The picture will load when you're back online.",
  wallSoon: "The wall view is on its way.",
  stripLabel: "Images",
} as const;

export function viewerName(label: string): string {
  return `${label}, images`;
}

export function countLabel(index: number, count: number): string {
  return `${index + 1} of ${count}`;
}

export function imageOf(index: number, count: number): string {
  return `Image ${countLabel(index, count)}`;
}

/** The strip's button name; a wall slide says what it is. */
export function stripButtonName(slide: ViewerSlide, index: number, count: number): string {
  const base = imageOf(index, count);
  return slide.kind === "wall" ? `${base}, on a wall` : base;
}

function sentence(text: string): string {
  const trimmed = text.trim().replace(/[.\s]+$/, "");
  return trimmed ? `${trimmed}.` : "";
}

/** What a screen reader hears on each change: "Image 3 of 5. {alt}." */
export function changeAnnouncement(slide: ViewerSlide, index: number, count: number): string {
  const head = `${imageOf(index, count)}.`;
  switch (slide.kind) {
    case "image":
      return [head, sentence(slide.alt)].filter(Boolean).join(" ");
    case "video":
      return [head, sentence(slide.caption ?? "Video")].filter(Boolean).join(" ");
    case "wall":
      return [head, VIEWER_COPY.wall].join(" ");
  }
}

/** The caption's two lines: the work and its maker, then what it is made of and how big it is. */
export function captionLines(caption: ViewerCaption): { work: string; details: string } {
  const maker = [caption.artist ? `by ${caption.artist}` : "", caption.year ?? ""]
    .filter(Boolean)
    .join(", ");
  return {
    work: [caption.title, maker].filter(Boolean).join(", "),
    details: [caption.medium, caption.size].filter(Boolean).join(" · "),
  };
}
