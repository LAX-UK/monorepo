"use client";

import { type RefCallback, useCallback, useState } from "react";

/**
 * A ref for a plain `<img>` that reports a picture which is already broken when the ref attaches.
 *
 * `onError` alone is not enough: a picture that fails while the server-rendered page is still
 * hydrating fires its error event before React listens, and a plain `<img>` is not re-requested
 * afterwards (`next/image` is). A finished load with no width is a failed one, so check once on
 * attach. The check also runs again when `onBroken` changes, which is how a changed address gets
 * a fresh look.
 */
export function useBrokenImageRef(onBroken: () => void): RefCallback<HTMLImageElement> {
  return useCallback(
    (img: HTMLImageElement | null) => {
      if (img?.complete && img.naturalWidth === 0) onBroken();
    },
    [onBroken],
  );
}

export type ImageFailure = {
  /** True once the current `src` could not be loaded. */
  failed: boolean;
  /** Put on the `<img>`: catches a failure before hydration. */
  ref: RefCallback<HTMLImageElement>;
  /** Put on the `<img>`: catches a failure afterwards. */
  onError: () => void;
};

/**
 * Whether a plain `<img>` failed to load, for the one rule every surface follows: a failed
 * picture is replaced by what the surface shows with no picture, never the browser's
 * broken-image icon. Spread `ref` and `onError` on the image and render the fallback while
 * `failed` is true. The state belongs to the address, so a new `src` is tried again.
 */
export function useImageFailed(src: string | null | undefined): ImageFailure {
  const [failedSrc, setFailedSrc] = useState<string | null | undefined>(null);
  const markFailed = useCallback(() => setFailedSrc(src), [src]);
  const ref = useBrokenImageRef(markFailed);
  return { failed: src != null && failedSrc === src, ref, onError: markFailed };
}
