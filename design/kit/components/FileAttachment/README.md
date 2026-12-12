# FileAttachment

A file sent with a message or kept on a record: a 40px tile, the name opening the file in a new tab, its type and size, and a download control.

## When to use

- Messages, documents on a record, invoices. One card per file, as wide as its content.

## States

- Default, hover, pressed, focus-visible; image with a thumbnail or an icon; PDF.
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- The name is a link that says it opens in a new tab; the download control is named.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`FileAttachment`

Source: `packages/ui/src/lax/file-attachment.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
export type FileAttachmentProps = {
    /** The file's name as it reads on the card. */
    name: string;
    /** Where the file opens; the download control saves the same file. */
    href: string;
    /** Draws the tile: a photo shows its thumbnail when one is given, a PDF its icon. */
    kind: "image" | "pdf";
    /** "1.8 MB": shown after the type. */
    size?: string | null;
    /** "Sent 27 Oct 2026": what tells this file from another of its kind, shown last. */
    note?: string | null;
    /** A small preview of a photo; the icon is drawn without one. */
    thumbnailUrl?: string | null;
    className?: string;
};
/**
 * A file sent with a message or kept on a record: a 40px tile (the photo's thumbnail, or a file
 * icon), the name opening the file in a new tab, its type and size, and a download control. One
 * card per file, as wide as its content up to the space it sits in.
 */
export declare function FileAttachment({ name, href, kind, size, note, thumbnailUrl, className, }: FileAttachmentProps): import("react/jsx-runtime").JSX.Element;
```

## Preview

Live: the preview mounts `window.LAX.FileAttachment` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
