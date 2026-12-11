# Field

Label, guidance, control and inline error in one vertical rhythm; controls inside read their ids from it.

## When to use

- Wrap every form control (TextInput, MoneyInput, NativeSelect, PasswordInput, TokenInput) in a Field.
- Required is the default. Mark the exceptions `optional` (the label says "Optional"); never type "(optional)" and never use an asterisk. Filters pass `optional quiet`.
- `error` shows the message under the control with an icon in lax-danger and marks the control invalid. One-field forms show this inline error only; forms with two or more fields also show an ErrorSummary.
- ReadOnlyView turns a whole form into a view of the record: values at normal contrast, no control look.
- FieldError is the same inline message for a checkbox or radio row outside a Field.

## States

- Default, with description, invalid (message + `aria-invalid`), disabled, read-only, optional.
- Label 14/20 client, 13/20 staff, 500 weight; 6px gaps; message 12/16.
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- The label is a real `<label>`; description and error are wired through `aria-describedby`; required controls get `aria-required`.
- `announce` reads an error that appears while the field already has focus.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`Field`, `FieldError`, `ReadOnlyView`, `useField`, `useReadOnlyView`

Source: `packages/ui/src/lax/field.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
/**
 * Marks everything below it as a view of a record, not a form: fields show their values at
 * normal contrast with no editing affordance, selects and checkboxes show the chosen value, and
 * the controls that would change it are left to each page's own permission checks.
 */
export declare function ReadOnlyView({ readOnly, children, }: {
    readOnly?: boolean;
    children: React.ReactNode;
}): import("react/jsx-runtime").JSX.Element;
/** Whether the surrounding form is being shown as a read-only view. */
export declare function useReadOnlyView(): boolean;
export type FieldContextValue = {
    controlId: string;
    /** The label's id, for controls that are not labelable elements and name themselves with it. */
    labelId: string;
    describedBy: string | undefined;
    invalid: boolean;
    required: boolean;
    disabled: boolean;
    /** The form is a read-only view: controls show their value as content. */
    readOnly: boolean;
};
/** The ids and state a control inside a `Field` needs for its label, hint and error. */
export declare function useField(): FieldContextValue | null;
export type FieldProps = {
    label: React.ReactNode;
    /** Short guidance under the label, read with the control. */
    description?: React.ReactNode;
    /** Shown under the control and announced; marks the control invalid. */
    error?: string | null | undefined;
    /** Announces the error as it appears: for a field that already has focus when it fails. */
    announce?: boolean;
    /**
     * Marks the label "Optional" instead; required is the default. This is the one way to mark an
     * optional field (CSW-16): never type "(optional)" into the label, and never mark required
     * fields with an asterisk. Controls inside a required field set `aria-required`.
     */
    optional?: boolean;
    /** With `optional`, drops the visible "Optional" mark: for filters, where every field is optional. */
    quiet?: boolean;
    /** Keeps the label for assistive technology only, for a lone control whose purpose is plain (a search or sign-up box). */
    labelHidden?: boolean;
    disabled?: boolean;
    /** Use when the control renders its own id (e.g. a picker trigger). */
    id?: string;
    className?: string;
    children: React.ReactNode;
};
/**
 * Label, guidance, control and inline error in one vertical rhythm (label 20, gap 6, control,
 * gap 6, message 16; client density: 13/20). Controls inside read their ids from context, so every input is labelled
 * and described without wiring ids by hand.
 */
export declare function Field({ label, description, error, announce, optional, quiet, labelHidden, disabled, id, className, children, }: FieldProps): import("react/jsx-runtime").JSX.Element;
/**
 * The inline error under a control: an icon, the message in the danger colour. `Field` uses it
 * for its own control; a checkbox or radio row that stands outside a `Field` uses it directly,
 * with the id its control names in `aria-describedby`.
 */
export declare function FieldError({ id, announce, inRow, children, }: {
    id?: string | undefined;
    announce?: boolean | undefined;
    /** Set by `Field` inside a `FieldRow`: the message sits on the row's error grid row. */
    inRow?: boolean | undefined;
    children: React.ReactNode;
}): import("react/jsx-runtime").JSX.Element;
```

## Preview

Live: the preview mounts `window.LAX.Field` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
