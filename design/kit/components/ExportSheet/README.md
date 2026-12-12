# ExportSheet

One export sheet for every list: this view or everything, an optional period, the format as preset cards, and one Export action.

## When to use

- Any list that exports. It follows the list's filters by default, so the file matches what the person sees.

## States

- Open, exporting (the action shows progress), with or without a period.
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- As Dialog; the format is a radio group (PresetCards).
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`ExportSheet`

Source: `packages/ui/src/lax/export-sheet.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
export type ExportScope = "view" | "all";
export type ExportRequest<F extends string> = {
    scope: ExportScope;
    format: F;
    /** Whole days as `YYYY-MM-DD`, when the list offers a period. */
    from?: string;
    to?: string;
};
export type ExportSheetProps<F extends string> = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** What is exported, in the title: "sold works" makes "Export sold works". */
    subject: string;
    /** How many records the current view holds: "This view (23)". */
    viewCount: number;
    formats: readonly PresetOption<F>[];
    defaultFormat: F;
    /** Offer a period, with these first values. */
    period?: {
        from: string;
        to: string;
    };
    /** A line under the choices: "Large exports are prepared in the background…". */
    note?: React.ReactNode;
    /** Starts the export; the sheet closes once it resolves. */
    onExport: (request: ExportRequest<F>) => Promise<void> | void;
};
/**
 * One export sheet for every list: what (this view or everything), an optional period, the
 * format as preset cards, and one Export action. It follows the list's filters by default, so
 * the file matches what the person sees.
 */
export declare function ExportSheet<F extends string>({ open, onOpenChange, subject, viewCount, formats, defaultFormat, period, note, onExport, }: ExportSheetProps<F>): import("react/jsx-runtime").JSX.Element;
```

## Preview

Live: the preview mounts `window.LAX.ExportSheet` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
