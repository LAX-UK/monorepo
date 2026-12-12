# StatusBadge

The only status chip in LAX: a tinted badge with a cue (ring, dot, check or alert) and a sentence-case label.

## When to use

- Every domain status (order, lot, payout, consignment) through the app's status map (`defineStatusMap` + MappedStatusBadge). An unknown status still renders, humanised, in neutral.
- Tones: neutral, info (in review), accepted (taken on by the house), success (done, paid), warning (needs attention), danger (failed, blocked), live (neutral with the pulsing lax-live-dot).
- Roles are neutral: a role is not a status. For counts use Count; for where something happens use MarkerChip.

## States

- Static; the live dot pulses (off under reduced motion). `onImage` puts it on an opaque surface with a hairline over pictures. 20px tall, 12/16 at 500, lax-radius-badge.
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- The label carries the meaning; the cue backs it up so colour is never alone. Labels are never cut short.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`StatusBadge`, `MappedStatusBadge`, `defineStatusMap`, `humanizeStatus`, `statusBadgeVariants`, `STATUS_BADGE_TONE_CLASSES`, `STATUS_BADGE_DEFAULT_SHAPE`

Source: `packages/ui/src/components/ui/status-badge.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
export type StatusBadgeTone = "neutral" | "info" | "accepted" | "success" | "warning" | "danger" | "live";
/**
 * The cue drawn before the label, so a status never relies on its colour alone:
 * - `ring` (hollow): not started or inactive;
 * - `dot`: in progress (it pulses when the badge is live);
 * - `check`: done;
 * - `alert`: blocked or needs attention.
 */
export type StatusBadgeShape = "ring" | "dot" | "check" | "alert";
/**
 * Tint and label colour per tone: the LAX status palette (`--lax-<tone>-bg` and `-fg`), one for
 * Bid, the client workspace and both staff tools, whose text meets 4.5:1 on its tint in light and
 * dark (packages/branding/tests/lax-system.test.ts). A product that does not load the LAX system
 * (Shop, LAX Account) falls back to its own theme's status tokens. `accepted` is its own violet,
 * so work the house has taken on never shares the blue of work still in review. `live` is the
 * neutral badge with the pulsing live dot: something happening now is a state, not an alarm, and
 * red stays for outbid and overdue.
 */
export declare const STATUS_BADGE_TONE_CLASSES: Readonly<Record<StatusBadgeTone, string>>;
/** The cue a tone draws when the caller does not name one. */
export declare const STATUS_BADGE_DEFAULT_SHAPE: Readonly<Record<StatusBadgeTone, StatusBadgeShape>>;
/**
 * One size: 20px tall, 12/16 sentence-case label at weight 500. The corner is the LAX badge
 * radius (4px) wherever the LAX system is loaded, and a pill elsewhere.
 */
export declare const statusBadgeVariants: (props?: ({
    tone?: StatusBadgeTone | null | undefined;
} & import("class-variance-authority/types").ClassProp) | undefined) => string;
export type StatusBadgeProps = React.HTMLAttributes<HTMLSpanElement> & {
    tone?: StatusBadgeTone;
    /** Overrides the tone's default cue (see `StatusBadgeShape`). */
    shape?: StatusBadgeShape;
    /** Something happening now: the pulsing live dot. The `live` tone always is. */
    live?: boolean;
    /** A glyph in place of the status cue, for a tag that names a kind rather than a state. */
    icon?: React.ReactNode;
    /** An opaque surface with a hairline, so the badge reads on any picture it sits over. */
    onImage?: boolean;
};
/**
 * A status as a tinted badge: tone, cue and words together. Labels are written in sentence case
 * by the caller's status map; the badge never transforms case. The label is the meaning, so it is
 * never cut short: the cell around a badge wraps, the badge does not. For counts, use a count pill.
 */
export declare function StatusBadge({ className, tone, shape, live, icon, onImage, children, ...props }: StatusBadgeProps): import("react/jsx-runtime").JSX.Element;
/** How a domain status is shown: its sentence-case label, tone and, rarely, a live pulse. */
export type StatusPresentation = {
    label: string;
    tone: StatusBadgeTone;
    shape?: StatusBadgeShape;
    live?: boolean;
};
/** "partially_refunded" → "Partially refunded". */
export declare function humanizeStatus(status: string): string;
/**
 * One mapping per domain status (order, fulfilment, lot, account…). Each app declares its own
 * table; a status the API adds later still renders, as its humanised name in the neutral tone,
 * rather than breaking the page.
 */
export declare function defineStatusMap<T extends string>(map: Readonly<Record<T, StatusPresentation>>): (status: string) => StatusPresentation;
/** A domain status through its app's map. */
export declare function MappedStatusBadge({ status, present, className, }: {
    status: string;
    present: (status: string) => StatusPresentation;
    className?: string;
}): import("react/jsx-runtime").JSX.Element;
```

## Preview

Live: the preview mounts `window.LAX.StatusBadge` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
