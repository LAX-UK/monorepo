import { useId } from "react";
import { cn } from "../../lib/utils.js";

export type MediaPlaceholderProps = {
  /**
   * Short label from `PLACEHOLDER_LABELS`, e.g. "Lot artwork". It shows only when the frame is
   * 120px wide or more; a narrower frame (a thumbnail, a round avatar) shows the hatch alone, and
   * the label is still read to assistive tech. Never put initials or a name here: an artist
   * without a portrait uses `monogram`.
   */
  label?: string | undefined;
  /**
   * Initials shown large over the hatch, for an artist without a portrait. They scale with the
   * frame, and take the place of a text label.
   */
  monogram?: string | undefined;
  /** The work's title; read to assistive tech as "<title> placeholder" when there is no label. */
  title?: string | undefined;
  /**
   * Read to assistive tech exactly as given, in place of "<label or title> placeholder": for a
   * state staff need to hear, such as "No picture yet".
   */
  accessibleName?: string | undefined;
  /**
   * Hidden from assistive tech, for a placeholder beside text that already names the thing (a
   * thumbnail in a titled row). Looks the same.
   */
  decorative?: boolean | undefined;
  tone?: "light" | "dark" | "auto" | undefined;
  /** Intrinsic aspect ratio, matching the mockup helper's [width, height]. */
  aspect?: readonly [number, number] | undefined;
  /** Fill the nearest relative parent. Defaults to true when no aspect is provided. */
  fill?: boolean | undefined;
  shape?: "rect" | "circle" | undefined;
  loading?: boolean | undefined;
  className?: string | undefined;
};

/**
 * `dark` is dark whatever the page theme, for placeholders on a dark frame such as an image
 * viewer. The page's dark tokens sit on `html.dark`, which a local class cannot reach, so the dark
 * tone draws with the lax role tokens inside a `data-lax-scheme="dark"` scope: lax-system declares
 * its `light-dark()` pairs again there, under `color-scheme: dark`, so each resolves dark. The
 * classes read the `--lax-*` variables directly: the Tailwind `lax-*` names are resolved once on
 * the root, which would keep the page's scheme.
 */
const SURFACE_CLASS = {
  light: "bg-surface-container",
  dark: "bg-(--lax-sunken)",
  auto: "bg-surface-container dark:bg-surface-container-low",
} as const;

const LINE_CLASS = {
  light: "text-brand-100",
  dark: "text-(--lax-line)",
  auto: "text-brand-100 dark:text-brand-400",
} as const;

/**
 * The label uses the secondary text colour, which keeps 4.5:1 on the hatched surface in every
 * tone: the theme's for `light` and `auto`, the dark lax one for `dark`.
 */
const LABEL_CLASS = {
  light: "text-on-surface-variant",
  dark: "text-(--lax-muted)",
  auto: "text-on-surface-variant",
} as const;

/**
 * The hatched placeholder every product uses for a picture that is missing or cannot load. Its
 * look is shared and never restyled per surface.
 *
 * A placeholder with a label or monogram is an inline-size container (that is how the label hides
 * under 120px and the monogram scales), so its width cannot come from its content: give it a
 * definite width (`fill`, `w-full` or an explicit size), never a shrink-to-fit parent.
 */
export function MediaPlaceholder({
  label,
  monogram,
  title,
  accessibleName,
  decorative = false,
  tone = "auto",
  aspect,
  fill,
  shape = "rect",
  loading = false,
  className,
}: MediaPlaceholderProps) {
  const patternId = useId().replace(/:/g, "");
  const shouldFill = fill ?? !aspect;
  const normalizedLabel = monogram ? undefined : label?.trim();
  const normalizedMonogram = monogram?.trim();
  const spoken = normalizedLabel || title?.trim();

  return (
    <div
      {...(decorative
        ? { "aria-hidden": true }
        : {
            role: "img",
            "aria-label":
              accessibleName ?? (spoken ? `${spoken} placeholder` : "Image placeholder"),
          })}
      {...(tone === "dark" ? { "data-lax-scheme": "dark" } : {})}
      className={cn(
        "overflow-hidden",
        shouldFill ? "absolute inset-0 h-full w-full" : "relative w-full",
        shape === "circle" && "rounded-full",
        (normalizedMonogram || normalizedLabel) && "[container-type:inline-size]",
        loading && "lax-skeleton",
        SURFACE_CLASS[tone],
        className,
      )}
      style={aspect ? { aspectRatio: `${aspect[0]} / ${aspect[1]}` } : undefined}
    >
      <svg
        width="100%"
        height="100%"
        className={cn("block h-full w-full", SURFACE_CLASS[tone], LINE_CLASS[tone])}
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden
      >
        <title>
          {normalizedLabel ? `${normalizedLabel} placeholder pattern` : "Image placeholder pattern"}
        </title>
        <defs>
          <pattern
            id={patternId}
            patternUnits="userSpaceOnUse"
            width="18"
            height="18"
            patternTransform="rotate(45)"
            suppressHydrationWarning
          >
            <rect width="18" height="18" fill="transparent" />
            <rect width="1" height="18" fill="currentColor" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${patternId})`} suppressHydrationWarning />
      </svg>
      {normalizedMonogram ? (
        <span
          aria-hidden="true"
          className={cn(
            "absolute inset-0 flex items-center justify-center font-headline font-medium tracking-tight",
            LABEL_CLASS[tone],
          )}
          style={{ fontSize: "clamp(0.875rem, 24cqw, 2.25rem)" }}
        >
          {normalizedMonogram}
        </span>
      ) : null}
      {normalizedLabel ? (
        <span
          className={cn(
            // `@min-[120px]` is PLACEHOLDER_LABEL_MIN_WIDTH_PX: no script, the frame decides.
            "absolute inset-0 hidden items-center justify-center px-2 text-center font-label text-xs tracking-normal @min-[120px]:flex",
            LABEL_CLASS[tone],
          )}
        >
          {normalizedLabel}
        </span>
      ) : null}
    </div>
  );
}
