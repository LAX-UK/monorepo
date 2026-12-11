# Notice

A short message about the page or record, above the work it concerns, in four tones: info, success, warning and danger.

## When to use

- Why something cannot be done yet, that the record changed elsewhere, that a payment failed.
- One line of title, an optional line of detail, at most one or two actions on the right.
- Staff notices are tinted with a tinted edge. In client density info is calm (lax-surface with a hairline and a blue icon), while success, warning and danger keep their tint.
- Not dismissible today.

## States

- Info, success, warning, danger; with actions; `alert` (announced at once); `quiet` (not a live region).
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- `role="status"` by default, `"alert"` with `alert`, `"note"` with `quiet`. Every tone carries an icon, so it never relies on colour.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`Notice`

Source: `packages/ui/src/lax/notice.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
/**
 * Tone per concern. Staff notices are tinted throughout, with a tinted edge. In the client
 * workspace information is calm (the surface with a hairline and a blue icon), while success, a
 * warning or a block keeps its tint without an edge, so the notices that ask for action stand out.
 */
declare const toneClass: {
    readonly info: {
        readonly box: "border-lax-info-dot/30 bg-lax-info-bg text-lax-info-fg in-data-[lax-density=client]:border-lax-line in-data-[lax-density=client]:bg-lax-surface in-data-[lax-density=client]:text-lax-fg";
        readonly icon: "in-data-[lax-density=client]:text-lax-info-dot";
        readonly Icon: React.ForwardRefExoticComponent<Omit<import("lucide-react").LucideProps, "ref"> & React.RefAttributes<SVGSVGElement>>;
    };
    readonly success: {
        readonly box: "border-lax-success-dot/30 bg-lax-success-bg text-lax-success-fg in-data-[lax-density=client]:border-transparent";
        readonly icon: "";
        readonly Icon: React.ForwardRefExoticComponent<Omit<import("lucide-react").LucideProps, "ref"> & React.RefAttributes<SVGSVGElement>>;
    };
    readonly warning: {
        readonly box: "border-lax-warning-dot/35 bg-lax-warning-bg text-lax-warning-fg in-data-[lax-density=client]:border-transparent";
        readonly icon: "";
        readonly Icon: React.ForwardRefExoticComponent<Omit<import("lucide-react").LucideProps, "ref"> & React.RefAttributes<SVGSVGElement>>;
    };
    readonly danger: {
        readonly box: "border-lax-danger/30 bg-lax-danger-bg text-lax-danger-fg in-data-[lax-density=client]:border-transparent";
        readonly icon: "";
        readonly Icon: React.ForwardRefExoticComponent<Omit<import("lucide-react").LucideProps, "ref"> & React.RefAttributes<SVGSVGElement>>;
    };
};
export type NoticeTitleElement = "p" | "h2" | "h3" | "h4";
export type NoticeTone = keyof typeof toneClass;
/**
 * A short message about the page or record, above the work it concerns: why something cannot be
 * done yet, or that the record changed elsewhere. One line of title, an optional line of detail
 * and at most one or two actions on the right. `role="status"` unless `alert` is set, or
 * `role="note"` with `quiet` for text that changes as the person types. A 12px
 * block, like a card: dense for staff, 16px of padding and a 600 title for clients.
 */
export declare function Notice({ tone, title, titleAs: TitleElement, children, actions, alert, quiet, className, ...rest }: Omit<React.HTMLAttributes<HTMLDivElement>, "title" | "role" | "children"> & {
    tone?: NoticeTone;
    title: React.ReactNode;
    /** The element the title renders as, so a notice that heads a section keeps its heading level. */
    titleAs?: NoticeTitleElement;
    children?: React.ReactNode;
    actions?: React.ReactNode;
    /** Announce immediately (a failure the person must act on). */
    alert?: boolean;
    /**
     * Not a live region: for text that follows what the person types (a live preview), which
     * would otherwise be read out on every keystroke. Announce it separately once typing settles.
     */
    quiet?: boolean;
    className?: string;
}): import("react/jsx-runtime").JSX.Element;
export {};
```

## Preview

Live: the preview mounts `window.LAX.Notice` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
