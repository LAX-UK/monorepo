/**
 * The picture a pressed control opens: its own `<img>`, else the one in the frame it sits in
 * (the slide on show when the frame holds a gallery). Null when there is none; the caller then
 * falls back to `pagePictureWithin`.
 */
export function pictureFor(control: HTMLElement | null | undefined): HTMLElement | null {
  if (!control) return null;
  if (control instanceof HTMLImageElement) return control;
  return (
    control.querySelector("img") ??
    control.parentElement?.querySelector("[data-current-slide] img") ??
    control.parentElement?.querySelector("img") ??
    null
  );
}

/**
 * The picture on the page that the viewer grows from, when nothing was pressed: the largest `<img>` inside `root`, so the
 * strip's thumbnails are never chosen over the stage. Null when nothing there has a size.
 */
export function pagePictureWithin(root: ParentNode | null | undefined): HTMLElement | null {
  if (!root) return null;
  let best: HTMLElement | null = null;
  let bestArea = 0;
  for (const img of root.querySelectorAll("img")) {
    const { width, height } = img.getBoundingClientRect();
    if (width * height > bestArea) {
      best = img;
      bestArea = width * height;
    }
  }
  return best;
}
