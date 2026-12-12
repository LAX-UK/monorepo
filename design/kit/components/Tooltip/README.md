# Tooltip

A short label on hover or focus, for icon-only buttons; a small lax-ink chip, 12/16 at 500, with lax-shadow-md.

## When to use

- Name an icon-only button; add its `shortcut`. Never put essential content in a tooltip.
- ReasonTooltip says why a control is unavailable (Button `disabledReason` uses it).
- Shells render TooltipProvider once.

## States

- Closed, open (on hover or keyboard focus), multiline (wraps at 320px).
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- Radix tooltip: opens on focus as well as hover, closes on Escape.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`Tooltip`, `ReasonTooltip`, `TooltipProvider`, `tooltipClass`

Source: `packages/ui/src/lax/tooltip.tsx`, `packages/ui/src/lax/styles.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
/**
 * The tooltip context a shell provides once. Pages always render inside a shell; tests and
 * stand-alone previews that render primitives without one wrap them in this.
 */
export declare function TooltipProvider({ children }: {
    children: React.ReactNode;
}): import("react/jsx-runtime").JSX.Element;
/** A short label on hover or focus, for icon-only buttons. Never holds essential content. */
export declare function Tooltip({ label, side, shortcut, multiline, children, }: {
    label: string;
    side?: "top" | "right" | "bottom" | "left";
    shortcut?: string;
    /** A sentence rather than a name: wraps at 320px instead of running on one line. */
    multiline?: boolean;
    children: React.ReactElement;
}): import("react/jsx-runtime").JSX.Element;
/**
 * The reason a control is unavailable, on hover and focus. It brings its own provider, so a
 * control that explains itself works outside a shell too.
 */
export declare function ReasonTooltip({ reason, side, children, }: {
    reason: string;
    side?: "top" | "right" | "bottom" | "left";
    children: React.ReactElement;
}): import("react/jsx-runtime").JSX.Element;

/**
 * Class lists shared by the LAX primitives. A plain module (no "use client"), so a server
 * component can use them as well as a client one.
 */
/**
 * A page title: 24/32 on phones, 28/36 from tablet up, Montserrat at 600. Every workspace page
 * (lists, details and access pages) draws its one h1 with this, so titles never change size
 * between pages.
 */
export declare const pageTitleClass = "font-lax-display text-lax-24 font-semibold tracking-tight text-lax-fg md:text-lax-28";
/** The tooltip surface: a small ink label, 12/16 at 500, raised over everything. */
export declare const tooltipClass = "flex items-center gap-2 rounded-lax-badge border-0 bg-lax-ink px-2 py-1 font-lax text-lax-12 font-medium text-lax-on-ink shadow-lax-md";
/**
 * How a read-only control draws its value: the field box without the control look, at the
 * foreground colour, so values read as content and not as disabled controls.
 */
export declare const readOnlyBox = "data-[readonly]:cursor-default data-[readonly]:border-lax-line! data-[readonly]:bg-transparent! data-[readonly]:text-lax-fg!";
/**
 * The field box shared by text inputs, the money input, pickers and selects: one border, one
 * radius, one hover, one focus ring and one error treatment, so every control in a form lines up.
 */
export declare const fieldBox: string;
/**
 * A link in running text or on its own line: ink, underlined with a 4px offset, 14/20 at 500
 * (the interface step follows the density). Underlined at rest, so it never relies on colour
 * alone; the line gets heavier on hover. The target size comes from the row, not from padding.
 */
export declare const textLinkClass: string;
/**
 * A link set inside a sentence: the same 1px underline at a 4px offset, heavier on hover, and the
 * same focus ring as `textLinkClass`, but it takes the sentence's size, weight and colour and
 * wraps as plain inline text. `textLinkClass` is 14px, medium and `inline-flex`, which would
 * change the size of the word it wraps and stop it breaking across lines.
 */
export declare const textLinkInlineClass: string;
```

## Preview

Live: the preview mounts `window.LAX.Tooltip` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
