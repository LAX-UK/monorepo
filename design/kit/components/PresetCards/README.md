# PresetCards

A choose-one setting as cards: a radio group where the chosen card has a 2px ink edge and a filled radio.

## When to use

- Alert styles, export formats, delivery choices: a few options that each need a sentence.
- `compact` for a list of choices inside a dialog; `columns` 1 to 3 follow the container's width.

## States

- Default, hover, focus-visible, selected, disabled with reason (the reason replaces the description), tag ("Recommended").
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- Radio group: arrows move between cards and the choice follows focus. Chosen is shown by the edge and the radio, not colour.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`PresetCards`

Source: `packages/ui/src/lax/preset-cards.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
export type PresetOption<T extends string> = {
    value: T;
    label: string;
    /** One sentence on what this choice does. */
    description?: string;
    /** A short tag beside the title: "Recommended". */
    tag?: React.ReactNode;
    /** Unavailable; the reason replaces the description ("Available once you bid"). */
    disabledReason?: string;
};
/** Columns by the width of the space the cards sit in, so they never squeeze in a narrow panel. */
declare const COLUMNS: {
    readonly 1: "grid-cols-1";
    readonly 2: "grid-cols-1 @md:grid-cols-2";
    readonly 3: "grid-cols-1 @md:grid-cols-2 @xl:grid-cols-3";
};
/**
 * A choose-one setting as cards: alert styles, export formats. A radio group, so arrows move
 * between cards and the choice follows focus. The chosen card has a 2px ink edge and a filled
 * radio, so it is unmistakable in both themes without colour; a disabled card says why.
 */
export declare function PresetCards<T extends string>({ value, onValueChange, options, label, columns, compact, checkedRef, className, }: {
    value: T;
    onValueChange: (value: T) => void;
    options: readonly PresetOption<T>[];
    /** The group's accessible name: "Alert style". */
    label: string;
    columns?: keyof typeof COLUMNS;
    /** Rows only as tall as their words: a list of choices in a dialog, not a settings page. */
    compact?: boolean;
    /** Reaches the chosen card, so a dialog can put focus on it when it opens. */
    checkedRef?: React.Ref<HTMLButtonElement>;
    className?: string;
}): import("react/jsx-runtime").JSX.Element;
export {};
```

## Preview

Live: the preview mounts `window.LAX.PresetCards` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
