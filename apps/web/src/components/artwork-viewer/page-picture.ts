/**
 * The picture on the page that the viewer grows from: the largest `<img>` inside `root`, so the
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
