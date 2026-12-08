"use client";

import { type RefCallback, useCallback, useRef, useState } from "react";

/**
 * A ref for a plain `<img>` that reports a picture which is already broken when it attaches.
 *
 * `onError` alone is not enough: a picture that fails while the server-rendered page is still
 * hydrating fires its error event before React listens, and a plain `<img>` is not re-requested
 * afterwards (`next/image` is). A finished load with no width is a failed one, so look once, when
 * the element attaches.
 *
 * The returned ref is stable and calls the latest `onBroken`. It must be: a ref that changes on
 * every render would look again at every commit, and a browser that has only just been told to
 * load a different file still reports the old, broken one for a moment, so a picture that is
 * about to load would be marked failed. Later failures arrive through `onError`.
 */
export function useBrokenImageRef(onBroken: () => void): RefCallback<HTMLImageElement> {
  const latest = useRef(onBroken);
  latest.current = onBroken;
  return useCallback((img: HTMLImageElement | null) => {
    if (img?.complete && img.naturalWidth === 0) latest.current();
  }, []);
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
