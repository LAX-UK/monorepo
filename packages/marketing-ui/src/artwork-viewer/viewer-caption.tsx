import { captionLines } from "./viewer-copy.js";
import type { ViewerCaption as ViewerCaptionData } from "./viewer-types.js";

/**
 * The caption under the work. On a desktop it is one centred line (the work, then what it is made
 * of and its size); on a phone it takes two or three lines, the work and its maker first and the
 * medium and size muted under them.
 */
export function ViewerCaption({ caption }: { caption: ViewerCaptionData }) {
  const { work, details } = captionLines(caption);
  return (
    <p
      data-viewer-caption=""
      className="max-w-full px-4 text-center text-lax-ui text-lax-fg md:truncate md:px-0"
    >
      <span className="font-medium">{work}</span>
      {details ? (
        <span className="block text-lax-muted md:inline">
          <span aria-hidden className="max-md:hidden">
            {" · "}
          </span>
          {details}
        </span>
      ) : null}
    </p>
  );
}
