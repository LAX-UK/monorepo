# TextInput

The boxed text field and text area of the kit, on the shared field box (fieldBox).

## When to use

- Any short or long free-text answer. Put it in a Field for its label, hint and error.
- `leading` and `trailing` hold an icon, a unit, "£" or a Kbd hint.
- Sizes: sm 32px (staff toolbars), md 36px (default), lg 44px (fields filled under time pressure). On a client phone every field is 44px.

## States

- Default (1px lax-control-edge on lax-surface), hover (lax-control-edge-hover), focus (2px lax-focus ring around the box, offset 2px), invalid (lax-danger edge), disabled (lax-sunken fill, lax-line edge, lax-disabled-fg text), read-only (lax-sunken fill).
- Field text is 14/20 on a computer and 16/24 on phones and touch screens (no iOS zoom), 14px at staff density at every width (text-lax-field).
- TextArea starts at 76px tall.
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- Labelled and described through Field.
- Icons inside are 16px in lax-subtle and decorative.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`TextInput`, `TextArea`, `fieldBox`, `readOnlyBox`

Source: `packages/ui/src/lax/input.tsx`, `packages/ui/src/lax/styles.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
declare const fieldSize: {
    readonly sm: "h-lax-control-sm text-lax-ui";
    readonly md: "h-lax-control-md text-lax-field";
    /** 44px at every pointer: fields filled under time pressure. */
    readonly lg: "h-lax-control-lg text-lax-field";
};
export type TextInputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, "size"> & {
    size?: keyof typeof fieldSize;
    /** Icon or text before the value, e.g. a search icon or "£". */
    leading?: React.ReactNode;
    /** Icon, unit or action after the value, e.g. a kbd hint. */
    trailing?: React.ReactNode;
    invalid?: boolean;
    /** Classes for the outer box (width, margins); `className` styles the input itself. */
    boxClassName?: string;
};
export declare const TextInput: React.ForwardRefExoticComponent<Omit<React.InputHTMLAttributes<HTMLInputElement>, "size"> & {
    size?: keyof typeof fieldSize;
    /** Icon or text before the value, e.g. a search icon or "£". */
    leading?: React.ReactNode;
    /** Icon, unit or action after the value, e.g. a kbd hint. */
    trailing?: React.ReactNode;
    invalid?: boolean;
    /** Classes for the outer box (width, margins); `className` styles the input itself. */
    boxClassName?: string;
} & React.RefAttributes<HTMLInputElement>>;
export type TextAreaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
    invalid?: boolean;
};
export declare const TextArea: React.ForwardRefExoticComponent<React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
    invalid?: boolean;
} & React.RefAttributes<HTMLTextAreaElement>>;
export {};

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

Live: the preview mounts `window.LAX.TextInput` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
