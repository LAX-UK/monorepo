/**
 * Types of the LAX kit (packages/ui/src/lax) as bundled in window.LAX. Documentation only:
 * generated from the TypeScript sources with tsc, imports dropped. React 18 types apply.
 * Preview helpers, not part of the kit: LAX.toast (sonner's toast) and LAX.icons (lucide icons).
 */

// ---- packages/ui/src/lax/button.ts(x) ----
/**
 * The LAX system button, for the staff tools and the client workspace. Its look is
 * `buttonVariants` (a plain module, so server components can use the classes too).
 */
export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants> & {
    /** Render the child (e.g. a router link) with button styling. */
    asChild?: boolean;
    /** Shows a spinner in place of the leading icon and blocks repeat clicks; width is kept. */
    loading?: boolean;
    /** Leading icon element, e.g. `<Plus />`. */
    icon?: React.ReactNode;
    /**
     * Disables the button and says why ("Refunds open once payment settles"). The button stays
     * focusable (`aria-disabled`, not `disabled`) and shows the reason in a tooltip on hover and
     * focus, so keyboard and screen reader users can find out what blocks it.
     */
    disabledReason?: string;
  };
export declare const Button: React.ForwardRefExoticComponent<
  React.ButtonHTMLAttributes<HTMLButtonElement> &
    VariantProps<
      (
        props?:
          | ({
              variant?:
                | "link"
                | "primary"
                | "secondary"
                | "ghost"
                | "danger"
                | "danger-secondary"
                | null
                | undefined;
              size?:
                | "lg"
                | "sm"
                | "md"
                | "icon-xs"
                | "icon-sm"
                | "icon-md"
                | "icon-lg"
                | null
                | undefined;
            } & import("class-variance-authority/types").ClassProp)
          | undefined,
      ) => string
    > & {
      /** Render the child (e.g. a router link) with button styling. */
      asChild?: boolean;
      /** Shows a spinner in place of the leading icon and blocks repeat clicks; width is kept. */
      loading?: boolean;
      /** Leading icon element, e.g. `<Plus />`. */
      icon?: React.ReactNode;
      /**
       * Disables the button and says why ("Refunds open once payment settles"). The button stays
       * focusable (`aria-disabled`, not `disabled`) and shows the reason in a tooltip on hover and
       * focus, so keyboard and screen reader users can find out what blocks it.
       */
      disabledReason?: string;
    } & React.RefAttributes<HTMLButtonElement>
>;

// ---- packages/ui/src/lax/button-variants.ts(x) ----
/**
 * The look of the LAX system button, for the staff tools and the client workspace. Six variants:
 * primary (one per view, a flat ink fill), secondary (an edge at 3:1, no fill, no shadow), ghost
 * (toolbars, rows), danger (the final destructive confirm, red fill), danger-secondary (a
 * destructive action that opens that confirm) and link (a text action, underlined). Sizes: sm 32,
 * md 36 and lg 44; the label follows the density (13px staff, 14px client), and in the client
 * workspace every size grows to 44px on a phone. Icons are 16px in every size so they centre on
 * the same optical line as the label.
 */
export declare const buttonVariants: (
  props?:
    | ({
        variant?:
          | "link"
          | "primary"
          | "secondary"
          | "ghost"
          | "danger"
          | "danger-secondary"
          | null
          | undefined;
        size?:
          | "lg"
          | "sm"
          | "md"
          | "icon-xs"
          | "icon-sm"
          | "icon-md"
          | "icon-lg"
          | null
          | undefined;
      } & import("class-variance-authority/types").ClassProp)
    | undefined,
) => string;

// ---- packages/ui/src/lax/button-link.ts(x) ----
export type ButtonLinkProps = Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href"> &
  VariantProps<typeof buttonVariants> & {
    href: string;
    /**
     * The app's link component (e.g. `next/link`) for client-side navigation; a plain anchor when
     * left out (external addresses, sign-in hand-offs).
     */
    Link?: React.ElementType;
    /** Leading icon element, e.g. `<Plus />`. */
    icon?: React.ReactNode;
    prefetch?: boolean;
    /** Forwarded to the app's link component; only meaningful with `Link`. */
    scroll?: boolean;
    /** Forwarded to the app's link component: replace the current history entry instead of adding one. */
    replace?: boolean;
  };
/**
 * A link that looks like a button, safe to render from a server component. `Button asChild` with
 * a `<Link>` child built on the server can reach the Slot as a deferred reference, and the Slot
 * then renders nothing; here the link element is made on the client, next to the Slot.
 */
export declare function ButtonLink({
  href,
  Link,
  variant,
  size,
  icon,
  className,
  children,
  prefetch,
  ...anchor
}: ButtonLinkProps): import("react/jsx-runtime").JSX.Element;

// ---- packages/ui/src/lax/text-link.ts(x) ----
export type TextLinkProps = Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  href: string;
  /** The app's link component (e.g. `next/link`); a plain anchor when left out. */
  Link?: LinkComponent | React.ElementType;
  /** Adds the 16px chevron that marks a list's "View all". */
  chevron?: boolean;
  prefetch?: boolean;
  /** Opens in a new tab: adds the external icon and a spoken note, and sets `target` and `rel`. */
  external?: boolean;
};
/**
 * The LAX text link: ink and underlined (`textLinkClass`), for running text, "View all" and
 * inline actions. Safe to render from a server component. Anchor attributes pass through.
 */
export declare function TextLink({
  href,
  Link,
  chevron,
  className,
  children,
  prefetch,
  external,
  ...anchor
}: TextLinkProps): import("react/jsx-runtime").JSX.Element;

// ---- packages/ui/src/lax/inline-text-link.ts(x) ----
export type InlineTextLinkProps = Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  href: string;
  /** The app's link component (e.g. `next/link`); a plain anchor when left out. */
  Link?: LinkComponent | React.ElementType;
};
/**
 * A link set inside a sentence (`textLinkInlineClass`): the kit's underline, hover line and focus
 * ring, with the sentence's own size, weight and colour, wrapping as plain inline text. For a
 * stand-alone link or "View all", use `TextLink`. Safe to render from a server component.
 */
export declare function InlineTextLink({
  href,
  Link,
  className,
  children,
  ...anchor
}: InlineTextLinkProps): import("react/jsx-runtime").JSX.Element;

// ---- packages/ui/src/lax/link.ts(x) ----
/**
 * The primitives never import a router. Apps pass their own link (e.g. `next/link`) so navigation stays
 * client-side, and tests pass a plain anchor.
 */
export type LinkProps = {
  href: string;
  className?: string;
  children?: React.ReactNode;
  "aria-current"?: "page" | "true";
  "aria-label"?: string;
  onClick?: (event: React.MouseEvent<HTMLAnchorElement>) => void;
  prefetch?: boolean;
};
export type LinkComponent = React.ComponentType<LinkProps>;
export declare function PlainLink({
  prefetch: _prefetch,
  children,
  ...props
}: LinkProps): import("react/jsx-runtime").JSX.Element;

// ---- packages/ui/src/lax/file-picker-button.ts(x) ----
export type FilePickerButtonProps = Omit<ButtonProps, "onClick" | "type" | "asChild"> & {
  /** Called with the chosen files; the same file can be chosen again afterwards. */
  onFiles: (files: File[]) => void;
  /** Accepted media types, e.g. "application/pdf,image/jpeg". */
  accept?: string;
  multiple?: boolean;
};
/**
 * A LAX button that opens the file chooser: the native file input stays hidden inside, so pages
 * never draw one. Takes the button's look, icon and `disabledReason` (the chooser does not open
 * while a reason is given).
 */
export declare function FilePickerButton({
  onFiles,
  accept,
  multiple,
  disabledReason,
  disabled,
  children,
  ...button
}: FilePickerButtonProps): import("react/jsx-runtime").JSX.Element;

// ---- packages/ui/src/lax/selection-bar.ts(x) ----
/**
 * The bar that appears while rows of a list are picked: how many, a way to clear the pick, and
 * the actions that apply to all of them. It stays in reach at the bottom of the window (above
 * the phone tab bar) and is announced when the count changes.
 */
export declare function SelectionBar({
  count,
  noun,
  onClear,
  children,
  className,
}: {
  /** How many rows are picked; the bar is not shown for none. */
  count: number;
  /** What is picked, singular and plural: ["notification", "notifications"]. */
  noun: readonly [string, string];
  onClear: () => void;
  /** The actions, as buttons; the last is the main one. */
  children: React.ReactNode;
  className?: string;
}): import("react/jsx-runtime").JSX.Element | null;

// ---- packages/ui/src/lax/field.ts(x) ----
/**
 * Marks everything below it as a view of a record, not a form: fields show their values at
 * normal contrast with no editing affordance, selects and checkboxes show the chosen value, and
 * the controls that would change it are left to each page's own permission checks.
 */
export declare function ReadOnlyView({
  readOnly,
  children,
}: {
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
export declare function Field({
  label,
  description,
  error,
  announce,
  optional,
  quiet,
  labelHidden,
  disabled,
  id,
  className,
  children,
}: FieldProps): import("react/jsx-runtime").JSX.Element;
/**
 * The inline error under a control: an icon, the message in the danger colour. `Field` uses it
 * for its own control; a checkbox or radio row that stands outside a `Field` uses it directly,
 * with the id its control names in `aria-describedby`.
 */
export declare function FieldError({
  id,
  announce,
  inRow,
  children,
}: {
  id?: string | undefined;
  announce?: boolean | undefined;
  /** Set by `Field` inside a `FieldRow`: the message sits on the row's error grid row. */
  inRow?: boolean | undefined;
  children: React.ReactNode;
}): import("react/jsx-runtime").JSX.Element;

// ---- packages/ui/src/lax/field-row.ts(x) ----
export declare const FieldRowContext: React.Context<boolean>;
/** Whether the field is placed in a `FieldRow` (it then draws its parts on the row's grid). */
export declare function useInFieldRow(): boolean;
export type FieldRowProps = {
  /** Columns once the row has room; narrower, the fields stack. Uneven spans: `sm:col-span-2` on a Field's `className`. */
  columns?: 2 | 3 | 4;
  /** The breakpoint where the columns begin; `base` keeps them at every width (a from/to pair). */
  from?: "base" | "sm" | "md" | "lg";
  /** Space between fields in Tailwind steps (2 = 8px, 3 = 12px, 4 = 16px, 5 = 20px, 6 = 24px). */
  gap?: 2 | 3 | 4 | 5 | 6;
  className?: string;
  children: React.ReactNode;
};
/**
 * Fields side by side. Put `Field`s directly inside: their labels, hints, controls and errors
 * share grid rows, so one field's hint or error never pushes its neighbour's control out of line
 * (see field-row.css). Use this, not a `grid-cols-*` wrapper, wherever fields share a row.
 */
export declare function FieldRow({
  columns,
  from,
  gap,
  className,
  children,
}: FieldRowProps): import("react/jsx-runtime").JSX.Element;

// ---- packages/ui/src/lax/input.ts(x) ----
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
export declare const TextInput: React.ForwardRefExoticComponent<
  Omit<React.InputHTMLAttributes<HTMLInputElement>, "size"> & {
    size?: keyof typeof fieldSize;
    /** Icon or text before the value, e.g. a search icon or "£". */
    leading?: React.ReactNode;
    /** Icon, unit or action after the value, e.g. a kbd hint. */
    trailing?: React.ReactNode;
    invalid?: boolean;
    /** Classes for the outer box (width, margins); `className` styles the input itself. */
    boxClassName?: string;
  } & React.RefAttributes<HTMLInputElement>
>;
export type TextAreaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
  invalid?: boolean;
};
export declare const TextArea: React.ForwardRefExoticComponent<
  React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
    invalid?: boolean;
  } & React.RefAttributes<HTMLTextAreaElement>
>;

// ---- packages/ui/src/lax/styles.ts(x) ----
/**
 * Class lists shared by the LAX primitives. A plain module (no "use client"), so a server
 * component can use them as well as a client one.
 */
/**
 * A page title: 24/32 on phones, 28/36 from tablet up, Montserrat at 600. Every workspace page
 * (lists, details and access pages) draws its one h1 with this, so titles never change size
 * between pages.
 */
export declare const pageTitleClass =
  "font-lax-display text-lax-24 font-semibold tracking-tight text-lax-fg md:text-lax-28";
/** The tooltip surface: a small ink label, 12/16 at 500, raised over everything. */
export declare const tooltipClass =
  "flex items-center gap-2 rounded-lax-badge border-0 bg-lax-ink px-2 py-1 font-lax text-lax-12 font-medium text-lax-on-ink shadow-lax-md";
/**
 * How a read-only control draws its value: the field box without the control look, at the
 * foreground colour, so values read as content and not as disabled controls.
 */
export declare const readOnlyBox =
  "data-[readonly]:cursor-default data-[readonly]:border-lax-line! data-[readonly]:bg-transparent! data-[readonly]:text-lax-fg!";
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

// ---- packages/ui/src/lax/password-input.ts(x) ----
export type PasswordInputProps = Omit<TextInputProps, "type" | "trailing" | "boxClassName"> & {
  /**
   * Classes for the wrapper that holds the field box and the Caps Lock line (width, margins).
   * Unlike `TextInput`, it does not reach the field box itself, which keeps the kit's look and
   * makes room for the reveal button; `className` still styles the input.
   */
  boxClassName?: string;
};
/**
 * The one password field (CSW-21): the boxed field with its own show and hide button, so each
 * password on a form is revealed on its own. The button is 44px wide and the field's full height,
 * which is 44px on a phone or touch screen. It keeps one name ("Show password") and its pressed
 * state says whether the password is showing, as the hosted sign-in toggle does (WAI-ARIA button
 * pattern); only the icon changes. While Caps Lock is on, a line under the field says so, in a
 * polite live region so it is announced as it appears, and the field points to it. It reads its label, hint and error from the
 * surrounding `Field`, like every other lax control.
 */
export declare const PasswordInput: React.ForwardRefExoticComponent<
  Omit<TextInputProps, "type" | "trailing" | "boxClassName"> & {
    /**
     * Classes for the wrapper that holds the field box and the Caps Lock line (width, margins).
     * Unlike `TextInput`, it does not reach the field box itself, which keeps the kit's look and
     * makes room for the reveal button; `className` still styles the input.
     */
    boxClassName?: string;
  } & React.RefAttributes<HTMLInputElement>
>;

// ---- packages/ui/src/lax/money-input.ts(x) ----
export type MoneyInputProps = Omit<
  TextInputProps,
  "value" | "defaultValue" | "onChange" | "type" | "leading" | "inputMode"
> & {
  /** Whole pence, or null when empty or not yet a valid amount. */
  value: number | null;
  /**
   * Called on each edit with the pence, and the parse result, which tells an empty field from one
   * that does not read as an amount (an optional amount left empty is not an error).
   */
  onValueChange: (pence: number | null, parsed: ParsedPence) => void;
  /** Classes for the leading "£", e.g. a staff muted colour. */
  currencyClassName?: string;
};
/**
 * The one amount field (CSW-12): a leading "£", the decimal keypad on phones, and whole pence for
 * the form. Typing reads the way people write money, "5,000", "£5,000" or "5000.50", so a comma
 * never cuts an amount short. The text stays exactly as typed while the field has focus and is
 * tidied to two decimals on blur, so typing is never fought. Figures are tabular, so a column of
 * amounts lines up. It reads its label, hint and error from the surrounding `Field`.
 */
export declare const MoneyInput: React.ForwardRefExoticComponent<
  Omit<TextInputProps, "leading" | "defaultValue" | "inputMode" | "onChange" | "type" | "value"> & {
    /** Whole pence, or null when empty or not yet a valid amount. */
    value: number | null;
    /**
     * Called on each edit with the pence, and the parse result, which tells an empty field from one
     * that does not read as an amount (an optional amount left empty is not an error).
     */
    onValueChange: (pence: number | null, parsed: ParsedPence) => void;
    /** Classes for the leading "£", e.g. a staff muted colour. */
    currencyClassName?: string;
  } & React.RefAttributes<HTMLInputElement>
>;

// ---- packages/ui/src/lax/token-input.ts(x) ----
export type TokenInputProps = {
  /** The tokens so far, in the order they were added. */
  value: readonly string[];
  onValueChange: (value: string[]) => void;
  /** Why a token is not valid ("Not an email address"), or `null`; invalid chips are marked. */
  validate?: (token: string) => string | null;
  /** How each token is kept: lower-cased emails, trimmed names. */
  normalise?: (token: string) => string;
  placeholder?: string;
  disabled?: boolean;
  /** The remove button's name for a chip: `Remove ${token}` by default. */
  removeLabel?: (token: string) => string;
  id?: string;
  className?: string;
  "aria-label"?: string;
};
/**
 * Several short values in one field, each a chip: email addresses to invite, tags. A comma,
 * semicolon, space or Enter finishes a value; pasting a list adds every item; Backspace in an
 * empty field takes the last chip back into the text so it can be corrected. Duplicates are
 * ignored. An invalid chip is drawn with the danger edge and its reason is its accessible
 * description, so it can be seen, heard and fixed in place.
 */
export declare function TokenInput({
  value,
  onValueChange,
  validate,
  normalise,
  placeholder,
  disabled,
  removeLabel,
  id,
  className,
  ...aria
}: TokenInputProps): import("react/jsx-runtime").JSX.Element;

// ---- packages/ui/src/lax/token-split.ts(x) ----
/** Characters that finish a token while typing; pasted text is split on any whitespace too. */
export declare const TOKEN_SEPARATOR: RegExp;
/** Splits typed or pasted text into tokens, dropping blanks. */
export declare function splitTokens(text: string): string[];

// ---- packages/ui/src/lax/native-select.ts(x) ----
export type NativeSelectOption<T extends string> = {
  value: T;
  label: string;
};
export type NativeSelectProps<T extends string> = Omit<
  React.SelectHTMLAttributes<HTMLSelectElement>,
  "value" | "onChange" | "children"
> & {
  value: T;
  onValueChange: (value: T) => void;
  options: readonly NativeSelectOption<T>[];
};
/**
 * A choose-one field with the platform's own picker: a wheel on a phone, a list on a computer.
 * It sits in the shared field box, so it lines up with text inputs, and reads its label, hint
 * and error from the surrounding `Field`. Use it for filters and short lists; a long list with
 * search wants a picker.
 */
export declare function NativeSelect<T extends string>({
  value,
  onValueChange,
  options,
  id,
  disabled,
  className,
  ...props
}: NativeSelectProps<T>): import("react/jsx-runtime").JSX.Element;

// ---- packages/ui/src/lax/select-menu.ts(x) ----
export type SelectMenuOption<T extends string> = {
  value: T;
  label: string;
};
export type SelectMenuProps<T extends string> = {
  value: T;
  onValueChange: (value: T) => void;
  options: readonly SelectMenuOption<T>[];
  /** What is being chosen, said before the current choice: "Role for Maya Okafor". */
  label: string;
  disabled?: boolean;
  /** The trigger's width: a list filter or a column of role pickers lines up at one width. */
  className?: string;
  size?: "sm" | "md";
};
/**
 * Choose one of a few values from a button that names the current one: a list filter ("All
 * roles"), a role in a row. A menu of radio items, so it reads as a choice to assistive
 * technology and works from the keyboard like every other menu; the button keeps the field's
 * height and edge so it lines up with search fields and inputs beside it.
 */
export declare function SelectMenu<T extends string>({
  value,
  onValueChange,
  options,
  label,
  disabled,
  className,
  size,
}: SelectMenuProps<T>): import("react/jsx-runtime").JSX.Element;

// ---- packages/ui/src/lax/checkbox.ts(x) ----
export type CheckboxProps = React.ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root>;
/**
 * The LAX checkbox: one build for every list and form. 16px for staff and 20px in the client
 * workspace, a 4px radius, the 3:1 control edge when empty and an ink fill with a check when on
 * (or a dash when `checked="indeterminate"`). The visible box is not the touch target: put it in
 * a row cell or label of 44px, as the list rows do.
 */
export declare const Checkbox: React.ForwardRefExoticComponent<
  Omit<CheckboxPrimitive.CheckboxProps & React.RefAttributes<HTMLButtonElement>, "ref"> &
    React.RefAttributes<HTMLButtonElement>
>;

// ---- packages/ui/src/lax/switch.ts(x) ----
type SwitchRootProps = React.ComponentPropsWithoutRef<typeof SwitchRoot>;
export type SwitchProps = SwitchRootProps & {
  /**
   * Held on by a rule the person cannot change here ("Required while you're bidding"). The
   * switch stays focusable and reads the reason as its description and in a tooltip; it shows a
   * lock in its thumb on a filled (on) track, so it never reads as off or as a broken control.
   */
  lockedReason?: string;
};
/**
 * The LAX switch: ink when on, the 3:1 control edge when off, a near-white thumb, and the one
 * focus ring. 32×20 for staff; 40×24 for clients, where it is a touch target in settings. The
 * colours and thumb are the same at both sizes.
 */
export declare function Switch({
  className,
  lockedReason,
  ...props
}: SwitchProps): import("react/jsx-runtime").JSX.Element;

// ---- packages/ui/src/lax/toggle-row.ts(x) ----
export type ToggleRowProps = {
  label: string;
  /** One line on what turning it on does: "Lot closing soon". */
  description?: React.ReactNode;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** Unavailable for now; the description says when it will be. */
  disabled?: boolean;
  /** Held on by a rule the person cannot change here; the reason is read and shown. */
  lockedReason?: string;
  /** The change is being saved: the switch keeps its new position and shows a spinner. */
  saving?: boolean;
  /** The change failed to save; the message replaces the description. */
  error?: string | null;
  className?: string;
};
/**
 * A setting as a row: label and description on the left, the switch on the right, at least 64px
 * tall. The label names the switch and the description describes it, so the whole row reads as
 * one control. A locked row adds its reason as a line of text at full contrast (and the switch
 * reads it as its description); a failed save says so under the label and announces it.
 */
export declare function ToggleRow({
  label,
  description,
  checked,
  onCheckedChange,
  disabled,
  lockedReason,
  saving,
  error,
  className,
}: ToggleRowProps): import("react/jsx-runtime").JSX.Element;

// ---- packages/ui/src/lax/preset-cards.ts(x) ----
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
export declare function PresetCards<T extends string>({
  value,
  onValueChange,
  options,
  label,
  columns,
  compact,
  checkedRef,
  className,
}: {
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

// ---- packages/ui/src/lax/error-summary.ts(x) ----
export type ErrorSummaryItem = {
  /** The id of the invalid control, so the line can move focus to it. */
  fieldId: string;
  /** The same sentence the field shows under itself. */
  message: string;
};
export type ErrorSummaryProps = {
  errors: readonly ErrorSummaryItem[];
  title?: string;
  /**
   * Changes once per failed submit (a submit counter). Focus moves to the summary only when the
   * key changes, so errors that clear while the person fixes fields never pull focus away. Keep
   * the summary mounted: it renders nothing without errors and remembers the last key.
   */
  focusKey?: string | number;
  className?: string;
};
/**
 * What to fix after a failed submit, at the top of the form: the danger notice with one link per
 * invalid field. It takes focus on each failed submit, so keyboard and screen reader users land on
 * it, and each line moves focus to its field. Messages match the inline errors word for word.
 */
export declare const ErrorSummary: React.ForwardRefExoticComponent<
  ErrorSummaryProps & React.RefAttributes<HTMLDivElement>
>;

// ---- packages/ui/src/lax/filter-chip.ts(x) ----
export type FilterChipProps = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "type"> &
  ChipState & {
    layout?: ChipLayout;
    /** Opens a menu: draws the trailing chevron. The menu trigger supplies `aria-haspopup`. */
    menu?: boolean;
    /** The change is being applied: the chip stays in place, announces it and ignores presses. */
    pending?: boolean;
  };
/** A button chip: a toggle, or the trigger of a menu. */
export declare const FilterChip: React.ForwardRefExoticComponent<
  Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "type"> &
    ChipState & {
      layout?: ChipLayout;
      /** Opens a menu: draws the trailing chevron. The menu trigger supplies `aria-haspopup`. */
      menu?: boolean;
      /** The change is being applied: the chip stays in place, announces it and ignores presses. */
      pending?: boolean;
    } & React.RefAttributes<HTMLButtonElement>
>;
export type FilterChipLinkProps = Omit<
  React.AnchorHTMLAttributes<HTMLAnchorElement>,
  "href" | "aria-current"
> &
  ChipState & {
    href: string;
    layout?: ChipLayout;
    /** The app's link component (e.g. `next/link`) for client-side navigation. */
    Link?: React.ElementType;
    scroll?: boolean;
    prefetch?: boolean;
  };
/**
 * A chip that navigates. The selected one is `aria-current="page"` (and never `aria-pressed`);
 * an unavailable one is a plain, non-interactive element, not a link to nowhere.
 */
export declare function FilterChipLink({
  href,
  selected,
  unavailable,
  layout,
  Link,
  className,
  children,
  ...anchor
}: FilterChipLinkProps): import("react/jsx-runtime").JSX.Element;
type RemovableBase = {
  /** The applied filter, e.g. "Paintings". The control is named "Remove Paintings". */
  label: string;
  className?: string;
};
export type RemovableFilterChipProps = RemovableBase &
  (
    | {
        onRemove: () => void;
        href?: never;
        Link?: never;
        scroll?: never;
        pending?: boolean;
      }
    | {
        href: string;
        Link?: React.ElementType;
        scroll?: boolean;
        onRemove?: never;
        pending?: never;
      }
  );
/** An applied filter: the label and a trailing X, one target that removes it. */
export declare function RemovableFilterChip(
  props: RemovableFilterChipProps,
): import("react/jsx-runtime").JSX.Element;

// ---- packages/ui/src/lax/filter-chip-class.ts(x) ----
/**
 * The filter chip look as a class list. A plain module, so a server component or a link the
 * caller renders itself (e.g. `FilterRow`) can use it; `FilterChip` and its siblings draw with it.
 */
export type ChipState = {
  /** The choice that is on. */
  selected?: boolean | undefined;
  /** The choice has no results; shown dashed and quiet, and cannot be pressed. */
  unavailable?: boolean | undefined;
};
export type ChipLayout = "pill" | "row";
export declare function filterChipClass({
  selected,
  unavailable,
  layout,
}: ChipState & {
  layout?: ChipLayout;
}): string;

// ---- packages/ui/src/lax/list-toolbar.ts(x) ----
export type ListSearchProps = {
  value: string;
  onValueChange: (value: string) => void;
  /** Names what is searched: "Search by artist, title or reference". */
  placeholder: string;
  /** The field's accessible name; defaults to the placeholder. */
  label?: string;
};
/** The list's search field, with a clear button once there is something to clear. */
export declare function ListSearch({
  value,
  onValueChange,
  placeholder,
  label,
}: ListSearchProps): import("react/jsx-runtime").JSX.Element;
/** Opens the filter sheet; the count says how many filters are applied. */
export declare function FilterButton({
  count,
  onClick,
  expanded,
}: {
  count: number;
  onClick: () => void;
  expanded: boolean;
}): import("react/jsx-runtime").JSX.Element;
export type SortOption<T extends string> = {
  value: T;
  label: string;
};
/** The list's order, as a menu of choices; the button names the current one. */
export declare function SortMenu<T extends string>({
  value,
  onValueChange,
  options,
  defaultOpen,
  autoFocus,
  busy,
}: {
  value: T;
  onValueChange: (value: T) => void;
  options: readonly SortOption<T>[];
  /** Open the menu when it mounts (e.g. it replaces a stand-in that was pressed). */
  defaultOpen?: boolean;
  /** Focus the button when it mounts (e.g. it replaces a stand-in that had focus). */
  autoFocus?: boolean;
  /** The change is being applied. */
  busy?: boolean;
}): import("react/jsx-runtime").JSX.Element;
export type AppliedFilter = {
  id: string;
  /** "Sent by: Lena Fischer". */
  label: string;
};
/**
 * The applied filters as chips, each with its own remove button, then "Clear all". Removing a
 * chip moves focus to the next one, or to "Clear all" after the last, so a keyboard user is never
 * dropped at the top of the page.
 */
export declare function FilterChips({
  filters,
  onRemove,
  onClearAll,
}: {
  filters: readonly AppliedFilter[];
  onRemove: (id: string) => void;
  onClearAll: () => void;
}): import("react/jsx-runtime").JSX.Element | null;
/**
 * The filters, in a sheet: on the right from 768px, from the bottom on a phone. The page owns
 * the fields; the sheet holds them and the two actions. "Show n results" applies and closes.
 */
export declare function FilterSheet({
  open,
  onOpenChange,
  children,
  resultCount,
  onApply,
  onClear,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
  /** How many records the chosen filters match, when known. */
  resultCount?: number;
  onApply: () => void;
  onClear: () => void;
}): import("react/jsx-runtime").JSX.Element;
/** "Showing 5 of 14" under a list, with "Show more" while there is more. */
export declare function ShowingCount({
  shown,
  total,
  onShowMore,
  loading,
}: {
  shown: number;
  total: number;
  onShowMore?: () => void;
  loading?: boolean;
}): import("react/jsx-runtime").JSX.Element | null;
export type ListToolbarProps = {
  /** The list's views, as links with counts. */
  tabs?: {
    items: readonly TabNavItem[];
    activeId: string;
    label: string;
    Link: LinkComponent;
    /** See `TabNav`: a short fixed set of views may scroll instead of folding into "More". */
    overflow?: "menu" | "scroll";
  };
  search?: ListSearchProps;
  /** The filter button opens the sheet; the page renders `FilterSheet` with its fields. */
  filter?: {
    count: number;
    open: boolean;
    onOpenChange: (open: boolean) => void;
  };
  /** The sort menu, rendered by the page so its value type is its own. */
  sort?: React.ReactNode;
  /** The applied filters; shown as chips under the controls. */
  chips?: React.ComponentProps<typeof FilterChips>;
  className?: string;
};
/**
 * The toolbar above every client list, in one order: tabs, then search with Filter and Sort,
 * then the applied filters. On a phone the tabs scroll sideways, search takes its own row and
 * Filter and Sort share the next.
 */
export declare function ListToolbar({
  tabs,
  search,
  filter,
  sort,
  chips,
  className,
}: ListToolbarProps): import("react/jsx-runtime").JSX.Element;

// ---- packages/ui/src/lax/sort-button.ts(x) ----
/** The sort trigger: a secondary button naming the current order. `SortMenu` opens a menu from it. */
export declare const SortButton: React.ForwardRefExoticComponent<
  Omit<
    Omit<
      React.ButtonHTMLAttributes<HTMLButtonElement> &
        import("class-variance-authority").VariantProps<
          (
            props?:
              | ({
                  variant?:
                    | "link"
                    | "primary"
                    | "secondary"
                    | "ghost"
                    | "danger"
                    | "danger-secondary"
                    | null
                    | undefined;
                  size?:
                    | "lg"
                    | "sm"
                    | "md"
                    | "icon-xs"
                    | "icon-sm"
                    | "icon-md"
                    | "icon-lg"
                    | null
                    | undefined;
                } & import("class-variance-authority/types").ClassProp)
              | undefined,
          ) => string
        > & {
          asChild?: boolean;
          loading?: boolean;
          icon?: React.ReactNode;
          disabledReason?: string;
        } & React.RefAttributes<HTMLButtonElement>,
      "children" | "icon"
    > & {
      label?: string | undefined;
    },
    "ref"
  > &
    React.RefAttributes<HTMLButtonElement>
>;

// ---- packages/ui/src/lax/tabs.ts(x) ----
export { Count, type CountTone };
export type TabNavItem = {
  id: string;
  label: string;
  href: string;
  count?: number;
  /** `attention` fills the count in ink, for work waiting on the reader. */
  countTone?: CountTone;
  /** What the count means, for assistive technology ("waiting"). */
  countLabel?: string;
  /**
   * Marks the item that is current. `page` (the default) is the page being viewed; `true` is the
   * section in view on a page of in-page links.
   */
  currentKind?: "page" | "true";
  /** For in-page links that scroll to a section instead of navigating. */
  onClick?: (event: React.MouseEvent<HTMLAnchorElement>) => void;
};
/**
 * Page-level tabs that are links (record sections): each is a real URL, so it can be opened in a
 * new tab and the back button works. The same tabs as a list's views, with a hairline under the
 * row; at narrow widths the tabs that do not fit go into "More".
 */
export declare function TabNav({
  items,
  activeId,
  label,
  Link,
  overflow,
  className,
}: {
  items: readonly TabNavItem[];
  activeId: string;
  label: string;
  Link: LinkComponent;
  /**
   * What happens when the tabs don't fit: `menu` moves the rest into "More"; `scroll` keeps a
   * short, fixed set of views in one row that scrolls sideways, with a fade at the edge.
   */
  overflow?: "menu" | "scroll";
  className?: string;
}): import("react/jsx-runtime").JSX.Element;
/**
 * Tabs that are links, on one line, in sentence case, with an ink underline under the current
 * one and the same `Count` beside any label that has one. When they do not fit, the ones that do
 * not go into a "More" menu instead of scrolling out of sight; the current tab always stays.
 * List views (`DataViews`) and record sections (`TabNav`) both use it, so tabs look and behave
 * the same everywhere.
 */
export declare function OverflowTabs({
  tabs,
  currentId,
  Link,
  label,
}: {
  tabs: readonly TabNavItem[];
  currentId: string | null;
  Link: LinkComponent;
  /** The navigation's accessible name: "Views", "Payout sections". */
  label: string;
}): import("react/jsx-runtime").JSX.Element;
/**
 * The pages inside one record tab, as a quieter row of links under it: a sale's "Bidders" tab
 * holds Registrations and Telephone bookings. Each is a real URL. The current one sits on a
 * selected fill rather than an underline, so the two levels never read as one row. A group holds
 * two or three pages, which fit at 375px; a longer row scrolls sideways rather than wrapping.
 */
export declare function SecondaryTabNav({
  items,
  activeId,
  label,
  Link,
  className,
}: {
  items: readonly TabNavItem[];
  activeId: string;
  label: string;
  Link: LinkComponent;
  className?: string;
}): import("react/jsx-runtime").JSX.Element;
export type SegmentOption<T extends string> = {
  value: T;
  label: string;
  /** Icon-only segments must still pass a label; it becomes the accessible name. */
  icon?: React.ReactNode;
  iconOnly?: boolean;
};
/**
 * Two to four mutually exclusive choices in one control (density, period, layout). The selected
 * segment lifts onto the surface; the track is sunken.
 */
export declare function SegmentedControl<T extends string>({
  value,
  onValueChange,
  options,
  label,
  size,
  disabled,
  className,
}: {
  value: T;
  onValueChange: (value: T) => void;
  options: readonly SegmentOption<T>[];
  label: string;
  size?: "sm" | "md";
  disabled?: boolean;
  className?: string;
}): import("react/jsx-runtime").JSX.Element;
export type SegmentLink = {
  id: string;
  label: string;
  href: string;
  /** Shown in a `Count` after the label; omit when it is not known. */
  count?: number;
  /** Read after the count: "lots". */
  countLabel?: string;
  /** Drawn before the label (e.g. a live dot); decorative. */
  leading?: React.ReactNode;
};
/**
 * `SegmentedControl` for choices that navigate: the same track and segments, each one a link. The
 * current one is `aria-current="page"` and lifts onto the surface. When the segments do not fit
 * (a phone), the row scrolls sideways.
 */
export declare function SegmentedLinks({
  items,
  activeId,
  label,
  Link,
  size,
  scroll,
  onSelect,
  className,
}: {
  items: readonly SegmentLink[];
  activeId: string;
  /** Names the group of choices: "Lot status". */
  label: string;
  /** The app's link component (e.g. `next/link`) for client-side navigation. */
  Link: React.ElementType;
  size?: "sm" | "md";
  /** Passed to the link component (`false` keeps the scroll position on navigation). */
  scroll?: boolean;
  onSelect?: () => void;
  className?: string;
}): import("react/jsx-runtime").JSX.Element;

// ---- packages/ui/src/lax/count-badge.ts(x) ----
export type CountTone = "neutral" | "attention";
export declare function Count({
  value,
  tone,
  label,
  className,
}: {
  value: number;
  tone?: CountTone;
  /** Read after the number by assistive technology: "3 waiting". */
  label?: string;
  className?: string;
}): import("react/jsx-runtime").JSX.Element;

// ---- packages/ui/src/lax/tab-panels.ts(x) ----
export type TabPanelItem = {
  id: string;
  /** The tab's first line, in the tab text style. */
  label: React.ReactNode;
  /** An optional second line: small, muted, tabular (a close time, a count). */
  detail?: React.ReactNode;
  /** The accessible name when it differs from the visible text. */
  name?: string;
  panel: React.ReactNode;
};
/**
 * Tabs that switch a panel in place, with no URL change: a tablist of tabs and one tabpanel
 * each. Arrow keys, Home and End move between tabs (one tab stop, roving focus). Every panel is
 * rendered and stacked in one cell, so the region keeps the height of the tallest and nothing
 * moves when the tab changes; inactive panels are inert and hidden from assistive technology.
 * The row scrolls sideways when the tabs do not fit, with a fade at the edge while more remain;
 * `trailing` (a link such as "All live sales") stays in view beside the tabs, never scrolled away.
 *
 * Use `TabNav` when each tab is its own page and URL, and `SegmentedControl` for two to four
 * short options that change a view setting. Use `Tabs` when the choices are peer content that the
 * reader switches between on one page.
 */
export declare function Tabs({
  items,
  value,
  onValueChange,
  label,
  trailing,
  className,
  barClassName,
}: {
  items: readonly TabPanelItem[];
  value: string;
  onValueChange: (id: string) => void;
  /** Accessible name of the tablist. */
  label: string;
  trailing?: React.ReactNode;
  className?: string;
  /** Added to the row of tabs only, to line it up with a page shell the panels must escape. */
  barClassName?: string;
}): import("react/jsx-runtime").JSX.Element;

// ---- packages/ui/src/lax/menu.ts(x) ----
/**
 * A menu that leaves the page as it is: non-modal, so opening it never hides the rest of the page
 * from assistive technology (a hidden page with a focusable skip link fails WCAG), while focus
 * still moves into the menu, arrows move through it, and Escape or a click outside closes it and
 * returns focus to the button.
 */
export declare function Menu({
  modal,
  ...props
}: React.ComponentPropsWithoutRef<typeof DropdownMenu>): import("react/jsx-runtime").JSX.Element;
export declare const MenuTrigger: React.ForwardRefExoticComponent<
  import("@radix-ui/react-dropdown-menu").DropdownMenuTriggerProps &
    React.RefAttributes<HTMLButtonElement>
>;
export declare function MenuContent({
  className,
  align,
  ...props
}: React.ComponentPropsWithoutRef<typeof DropdownMenuContent>): import(
  "react/jsx-runtime",
).JSX.Element;
export declare function MenuItem({
  className,
  tone,
  shortcut,
  disabledReason,
  disabled,
  children,
  asChild,
  ...props
}: React.ComponentPropsWithoutRef<typeof DropdownMenuItem> & {
  tone?: "default" | "danger";
  /** The item's keyboard shortcut, right-aligned: "e", "mod+c". */
  shortcut?: string;
  /** Disables the item and says why, on a line under its label. */
  disabledReason?: string;
}): import("react/jsx-runtime").JSX.Element;
export declare function MenuCheckboxItem({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof DropdownMenuCheckboxItem>): import(
  "react/jsx-runtime",
).JSX.Element;
export declare const MenuRadioGroup: React.ForwardRefExoticComponent<
  import("@radix-ui/react-dropdown-menu").DropdownMenuRadioGroupProps &
    React.RefAttributes<HTMLDivElement>
>;
/** One choice of several in a menu (density, page size); the chosen one shows a dot. */
export declare function MenuRadioItem({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof DropdownMenuRadioItem>): import(
  "react/jsx-runtime",
).JSX.Element;
export declare function MenuLabel({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof DropdownMenuLabel>): import(
  "react/jsx-runtime",
).JSX.Element;
/**
 * A line of muted text inside a menu that gives the reason a group of disabled items is
 * disabled. Items point to it with `aria-describedby`, so a screen reader hears the reason on
 * each one. It is not focusable and is not a menu item.
 */
export declare function MenuNote({
  className,
  ...props
}: React.ComponentPropsWithoutRef<"div">): import("react/jsx-runtime").JSX.Element;
export declare function MenuSeparator({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof DropdownMenuSeparator>): import(
  "react/jsx-runtime",
).JSX.Element;

// ---- packages/ui/src/lax/tooltip.ts(x) ----
/**
 * The tooltip context a shell provides once. Pages always render inside a shell; tests and
 * stand-alone previews that render primitives without one wrap them in this.
 */
export declare function TooltipProvider({
  children,
}: {
  children: React.ReactNode;
}): import("react/jsx-runtime").JSX.Element;
/** A short label on hover or focus, for icon-only buttons. Never holds essential content. */
export declare function Tooltip({
  label,
  side,
  shortcut,
  multiline,
  children,
}: {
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
export declare function ReasonTooltip({
  reason,
  side,
  children,
}: {
  reason: string;
  side?: "top" | "right" | "bottom" | "left";
  children: React.ReactElement;
}): import("react/jsx-runtime").JSX.Element;

// ---- packages/ui/src/lax/dialog.ts(x) ----
export type DialogPlacement = "center" | "side";
/** Centred dialog widths from 768px: 520px by default, 640 wide, 768 xl, 1024 2xl. */
export type DialogSize = "default" | "wide" | "xl" | "2xl";
export type DialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** One or two sentences under the title; read as the dialog's description. */
  description?: React.ReactNode;
  children?: React.ReactNode;
  /** The actions, right-aligned on a hairline: Cancel, then the one primary. */
  footer?: React.ReactNode;
  /**
   * `stacked` puts the footer's buttons one under another on a phone, the last (the primary) on
   * top at full width, so a long label such as "Confirm maximum of £125,000" keeps its padding.
   */
  footerLayout?: "row" | "stacked";
  /**
   * `center` is a dialog (520px, or 640px with `wide`); `side` is a sheet on the right (400px),
   * for filters. On a phone both become a bottom sheet with a grab handle.
   */
  placement?: DialogPlacement;
  wide?: boolean;
  /**
   * A width for a centred dialog that needs more than `wide`, such as media beside text. Wins
   * over `wide`.
   */
  size?: DialogSize;
  /**
   * The children fill the dialog edge to edge and lay themselves out (an image beside text).
   * The title and description are then read aloud only, and Close floats over the top right
   * corner instead of sitting in a header.
   */
  bleed?: boolean;
  /** Where focus lands on opening; by default the first focusable element. */
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  /**
   * Where focus goes on closing when the control that opened the dialog is gone (a button that
   * the action just replaced). Without it focus would fall back to the page.
   */
  returnFocusFallback?: () => HTMLElement | null;
};
/**
 * One dialog for the client workspace and the staff tools, as a focused task over the page. The
 * title and footer stay put while a tall body scrolls, so the actions are always in reach. On a
 * phone it rises from the bottom as a rounded card inset by the 16px gutter (grab handle, clear of
 * the safe area); from 768px it is a 12px-radius dialog, or a right-hand sheet for filters. Radix gives it the dialog role, a
 * focus trap, Escape to close and focus back on the control that opened it.
 */
export declare function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  footerLayout,
  placement,
  wide,
  size,
  bleed,
  initialFocusRef,
  returnFocusFallback,
}: DialogProps): import("react/jsx-runtime").JSX.Element;
/** Closes the surrounding dialog; for a footer's Cancel. */
export declare const DialogClose: React.ForwardRefExoticComponent<
  DialogPrimitive.DialogCloseProps & React.RefAttributes<HTMLButtonElement>
>;

// ---- packages/ui/src/lax/confirm-dialog.ts(x) ----
export type ConfirmDialogTone = "danger" | "warning" | "info";
export type ConfirmDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  body: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ConfirmDialogTone;
  loading?: boolean;
  /** Replaces the confirm label while loading ("Removing…"); "Working…" when not given. */
  loadingLabel?: string;
  onConfirm: () => void | Promise<void>;
};
/**
 * The workspace's confirmation for destructive or high-impact actions, on the kit dialog: Cancel,
 * then the one confirm, which shows its progress and ignores repeat presses. A plain-text `body` is the
 * dialog's description; richer content goes in the scrolling body so a long one (the withdrawal
 * terms) never pushes the buttons out of reach on a phone sheet.
 */
export declare function ConfirmDialog({
  open,
  onOpenChange,
  title,
  body,
  confirmLabel,
  cancelLabel,
  tone,
  loading,
  loadingLabel,
  onConfirm,
}: ConfirmDialogProps): import("react/jsx-runtime").JSX.Element;

// ---- packages/ui/src/lax/drawer.ts(x) ----
export type DrawerSide = "left" | "right";
export type DrawerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The edge the drawer slides from, at every width. */
  side?: DrawerSide;
  /**
   * The control that opens the drawer, rendered as-is. It is wired as the dialog's trigger, so it
   * carries `aria-controls`, `aria-expanded` and `aria-haspopup="dialog"`.
   */
  trigger?: React.ReactElement;
  /**
   * The top of the drawer. It must hold a `DrawerTitle`, which names the dialog, and may hold a
   * `DrawerDescription`, which describes it.
   */
  header: React.ReactNode;
  /** The body, laid out by the drawer's column gap. It scrolls with the drawer. */
  children?: React.ReactNode;
  /** Pinned to the bottom of the drawer when the content is shorter than the screen. */
  footer?: React.ReactNode;
  /** A Close button in the top-right corner, after the footer in focus order. */
  showClose?: boolean;
  closeLabel?: string;
  /** The drawer's width, as a width class. */
  widthClassName?: string;
  /**
   * The panel's surface classes (background, border colour, shadow, spacing), for a product that
   * paints its chrome with its own surface tokens. Merged over the kit's.
   */
  className?: string;
  /** The scrim's colour classes, for the same reason. Merged over the kit's. */
  overlayClassName?: string;
};
/**
 * A full-height panel from the left or right edge, at every width: a navigation menu or a panel
 * of options. Unlike `Dialog` it takes a header the caller lays out (an avatar beside a name), and
 * the body is not a separate scroll region: the whole drawer scrolls and the footer sits at the
 * bottom. Radix gives it the dialog role, a focus trap, Escape and the scrim to close, and the
 * scroll lock; focus goes back to whatever opened it, a frame late when that is inside a region
 * that was inert while the drawer was open (a phone tab bar).
 */
export declare function Drawer({
  open,
  onOpenChange,
  side,
  trigger,
  header,
  children,
  footer,
  showClose,
  closeLabel,
  widthClassName,
  className,
  overlayClassName,
}: DrawerProps): import("react/jsx-runtime").JSX.Element;
/** Names the drawer; place it in the header. */
export declare const DrawerTitle: React.ForwardRefExoticComponent<
  Omit<DialogPrimitive.DialogTitleProps & React.RefAttributes<HTMLHeadingElement>, "ref"> &
    React.RefAttributes<HTMLHeadingElement>
>;
/** Describes the drawer under its title; place it in the header. */
export declare const DrawerDescription: React.ForwardRefExoticComponent<
  Omit<DialogPrimitive.DialogDescriptionProps & React.RefAttributes<HTMLParagraphElement>, "ref"> &
    React.RefAttributes<HTMLParagraphElement>
>;

// ---- packages/ui/src/lax/shortcuts-dialog.ts(x) ----
/** One line of the list: what it does, and the keys that do it. */
export type ShortcutItem = {
  id: string;
  label: string;
  /**
   * The keys in kit syntax ("mod+k", "g h", "?"); several entries are alternatives, read as
   * "⌘K or /". A sequence's steps show as key caps side by side.
   */
  keys: readonly string[];
};
export type ShortcutGroup = {
  id: string;
  label: string;
  items: readonly ShortcutItem[];
};
export type KeyboardShortcutsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  groups: readonly ShortcutGroup[];
  /** One line under the list, such as where else the same keys work. */
  note?: React.ReactNode;
};
/**
 * The `?` list: the shortcuts that work right now, in groups side by side from 768px (one column
 * on a phone, where it rises as a bottom sheet). Each line is the action, then its keys.
 */
export declare function KeyboardShortcutsDialog({
  open,
  onOpenChange,
  groups,
  note,
}: KeyboardShortcutsDialogProps): import("react/jsx-runtime").JSX.Element;

// ---- packages/ui/src/lax/kbd.ts(x) ----
/** A keyboard hint, e.g. ⌘K. */
export declare function Kbd({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}): import("react/jsx-runtime").JSX.Element;
/**
 * "g o" as two key caps, "mod+s" as ⌘ S (Ctrl S off a Mac), "?" as itself, through
 * `shortcutKeyCaps`. The server renders ⌘ and the browser corrects it after mount, so the first
 * paint matches.
 */
export declare function ShortcutKeys({
  keys,
  className,
  sequence,
}: {
  keys: string;
  className?: string;
  /** How the steps of a sequence read: "G then H", or just the key caps side by side. */
  sequence?: "then" | "caps";
}): import("react/jsx-runtime").JSX.Element;

// ---- packages/ui/src/lax/search-palette.ts(x) ----
export type PaletteItem = {
  id: string;
  label: string;
  /** One muted line: "Lot 57 · won · payment overdue". */
  meta?: string;
  /** A 32px thumbnail or a 16px icon before the label. */
  media?: React.ReactNode;
  /** A "Go to" key sequence shown on the right: "g b". */
  shortcut?: string;
};
export type PaletteGroup = {
  id: string;
  label: string;
  items: readonly PaletteItem[];
};
export type SearchPaletteProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  query: string;
  onQueryChange: (query: string) => void;
  /** Names the account searched: "Search Northbank Gallery". */
  placeholder: string;
  /** The results, grouped by type; before typing, the recent items, pages and actions. */
  groups: readonly PaletteGroup[];
  onSelect: (item: PaletteItem) => void;
  /** `loading` while results are on their way; `error` when they could not be fetched. */
  status?: "ready" | "loading" | "error";
  /** Shown when there is nothing to show before typing (a new account). */
  emptyState?: {
    title: string;
    description: string;
  };
  /** What a role's narrower search leaves out, under the results. */
  scopeNote?: React.ReactNode;
};
/**
 * Search across the account the person is acting for, from ⌘K, / or the field in the bar. It
 * follows the WAI-ARIA combobox pattern: the field is a combobox that controls a listbox of
 * grouped options, the arrow keys move the active option (announced through
 * `aria-activedescendant` while focus stays in the field), Enter opens it and Escape closes the
 * palette and returns focus to whatever opened it. The results come in through props, so the
 * page decides what the role may see. On a phone it fills the screen with a back button.
 */
export declare function SearchPalette({
  open,
  onOpenChange,
  query,
  onQueryChange,
  placeholder,
  groups,
  onSelect,
  status,
  emptyState,
  scopeNote,
}: SearchPaletteProps): import("react/jsx-runtime").JSX.Element;
/** Opens the palette on ⌘K (Ctrl K off a Mac) from anywhere, and on / outside a field. */
export declare function useSearchPaletteShortcut(onOpen: () => void): void;

// ---- packages/ui/src/lax/export-sheet.ts(x) ----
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
export declare function ExportSheet<F extends string>({
  open,
  onOpenChange,
  subject,
  viewCount,
  formats,
  defaultFormat,
  period,
  note,
  onExport,
}: ExportSheetProps<F>): import("react/jsx-runtime").JSX.Element;

// ---- packages/ui/src/lax/notice.ts(x) ----
/**
 * Tone per concern. Staff notices are tinted throughout, with a tinted edge. In the client
 * workspace information is calm (the surface with a hairline and a blue icon), while success, a
 * warning or a block keeps its tint without an edge, so the notices that ask for action stand out.
 */
declare const toneClass: {
  readonly info: {
    readonly box: "border-lax-info-dot/30 bg-lax-info-bg text-lax-info-fg in-data-[lax-density=client]:border-lax-line in-data-[lax-density=client]:bg-lax-surface in-data-[lax-density=client]:text-lax-fg";
    readonly icon: "in-data-[lax-density=client]:text-lax-info-dot";
    readonly Icon: React.ForwardRefExoticComponent<
      Omit<import("lucide-react").LucideProps, "ref"> & React.RefAttributes<SVGSVGElement>
    >;
  };
  readonly success: {
    readonly box: "border-lax-success-dot/30 bg-lax-success-bg text-lax-success-fg in-data-[lax-density=client]:border-transparent";
    readonly icon: "";
    readonly Icon: React.ForwardRefExoticComponent<
      Omit<import("lucide-react").LucideProps, "ref"> & React.RefAttributes<SVGSVGElement>
    >;
  };
  readonly warning: {
    readonly box: "border-lax-warning-dot/35 bg-lax-warning-bg text-lax-warning-fg in-data-[lax-density=client]:border-transparent";
    readonly icon: "";
    readonly Icon: React.ForwardRefExoticComponent<
      Omit<import("lucide-react").LucideProps, "ref"> & React.RefAttributes<SVGSVGElement>
    >;
  };
  readonly danger: {
    readonly box: "border-lax-danger/30 bg-lax-danger-bg text-lax-danger-fg in-data-[lax-density=client]:border-transparent";
    readonly icon: "";
    readonly Icon: React.ForwardRefExoticComponent<
      Omit<import("lucide-react").LucideProps, "ref"> & React.RefAttributes<SVGSVGElement>
    >;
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
export declare function Notice({
  tone,
  title,
  titleAs: TitleElement,
  children,
  actions,
  alert,
  quiet,
  className,
  ...rest
}: Omit<React.HTMLAttributes<HTMLDivElement>, "title" | "role" | "children"> & {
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

// ---- packages/ui/src/lax/toaster.ts(x) ----
/**
 * Feedback after an action, bottom right on desktop, above the thumb on a phone. A raised surface
 * with a hairline, 8px radius and shadow md; a sentence-case title, one optional line and at most
 * one ink action (Undo). Success and failure carry an icon, never a colour fill, and a failure the
 * person must act on belongs on the page, not in a toast.
 *
 * The toaster renders at the end of `<body>`, outside the shell, so it takes the density as a
 * prop. `mobileOffset` lifts it above a phone's bottom tab bar; `offset` (24px on every side by
 * default) lets a host lift it on desktop too, above something docked at the bottom edge.
 */
export declare function Toaster({
  density,
  offset,
  mobileOffset,
}: {
  density?: LaxDensity;
  offset?: ComponentProps<typeof BaseToaster>["offset"];
  mobileOffset?: ComponentProps<typeof BaseToaster>["mobileOffset"];
}): import("react/jsx-runtime").JSX.Element;

// ---- packages/ui/src/lax/toast-durations.ts(x) ----
/** A plain confirmation stays 5s; one with Undo stays 10s, and both pause while hovered. */
export declare const TOAST_DURATION_MS = 5000;
export declare const UNDO_TOAST_DURATION_MS = 10000;

// ---- packages/ui/src/lax/skeleton.ts(x) ----
/** A placeholder bar at the final size of what is loading; hidden from assistive technology. */
export declare function Skeleton({
  className,
}: {
  className?: string;
}): import("react/jsx-runtime").JSX.Element;

// ---- packages/ui/src/lax/progress-bar.ts(x) ----
export type ProgressBarProps = {
  /** How full the bar is, 0–100, clamped. Fractions are kept, so the fill lands where a width would. */
  percent: number;
  /**
   * The accessible name ("Lots complete", "Uploading photo.jpg"). Omit it only when the bar
   * repeats progress already stated in words beside it: the bar is then hidden from assistive tech.
   */
  label?: string;
  /** The accessible value when it counts something other than percent: 12 of 40 lots. Otherwise the
        whole percent. */
  valueNow?: number;
  valueMax?: number;
  /** The value in words, when the numbers alone would not say it: "12 of 40 done". */
  valueText?: string;
  /** The track: height, colour and radius. A thin neutral pill by default. */
  className?: string;
  /** The fill's colour (and radius, when the track is not a pill). Ink by default. */
  fillClassName?: string;
  /** The caller's name for the fill's colour ("neutral", "danger"), set as `data-tone` on the fill. */
  tone?: string;
};
/**
 * How far along something is, as a thin bar. The fill is always the track's full width and slides
 * in from the left with `transform`, so it moves on the compositor rather than re-laying out the
 * page as a width animation would (TCM-22; docs/design/motion.md, "Compositor only"). Its leading
 * end keeps its own rounding and the track's rounding clips the other, so it looks exactly like a
 * bar of that width. It moves over the enter duration on the LAX ease-out, and not at all under
 * reduced motion.
 *
 * A bar that has started shows at least as much fill as it is tall. Below that, a translated fill
 * would be clipped on both sides into a thin lens, where a width would have drawn a small pill;
 * holding it at the track's height keeps the first sliver a round dot, as a width would draw it.
 * The track is a size container for that (`100cqh` is its height). Browsers without container
 * units get the plain translate, as `--lax-progress-min` is then never set. The track also
 * isolates its fill, so Safari keeps clipping the moving fill to the track's rounded corners.
 */
export declare function ProgressBar({
  percent,
  label,
  valueNow,
  valueMax,
  valueText,
  className,
  fillClassName,
  tone,
}: ProgressBarProps): import("react/jsx-runtime").JSX.Element;

// ---- packages/ui/src/lax/meter.ts(x) ----
export type MeterProps = {
  /** 0–100. */
  value: number;
  /** What is measured, with the figures: "£8,000 of £25,000 used". */
  label: string;
  className?: string;
};
/**
 * How much of a limit is in use: a thin track with an ink fill, turning to the warning colour
 * from 80% and the danger colour when it is full, so the state is never carried by length alone
 * (the label says it in words).
 */
export declare function Meter({
  value,
  label,
  className,
}: MeterProps): import("react/jsx-runtime").JSX.Element;

// ---- packages/ui/src/lax/empty-state.ts(x) ----
export type EmptyStateProps = {
  /**
   * The drawing from the shared LAX set, one per page: easel (start something), frame (nothing
   * on the wall), gavel (bids), parcel (purchases), ledger (money), plinth (a quiet list),
   * search (no results), lock (no access), ticket (not found) or askew (something went wrong).
   * The error variant always shows askew.
   */
  illustration: LaxIllustrationName;
  /** Usually a string; a product may put a visual-only eyebrow line inside it. */
  title: React.ReactNode;
  /**
   * A sentence that says what and why, then what to do. Left out only by a compact state whose
   * title already says it all ("No documents are listed for this work yet").
   */
  description?: React.ReactNode;
  /** One action when the person has one: the primary first, then at most one more. */
  actions?: React.ReactNode;
  /** A control that belongs to the state itself, such as a search field, between the sentence and the actions. */
  control?: React.ReactNode;
  /** Quiet extra routes under the actions ("While you wait"), set apart by a hairline. */
  whileYouWait?: React.ReactNode;
  /**
   * Replaces the drawing and the paper plate, for a plate that is not a drawing (the hatched
   * placeholder of a lot that does not exist). It is decorative, so it is hidden from assistive tech.
   */
  plate?: React.ReactNode;
  /**
   * `inline` sits inside a list's own card; `page` is the larger 5/7 page layout, with the page's
   * h1 unless `headingLevel` says the page already owns its h1.
   */
  layout?: "inline" | "page";
  /** `compact` for a narrow panel or a list row: a smaller plate and tighter padding. */
  size?: "default" | "compact";
  /** `error` is a calm "something went wrong": the askew drawing, announced to assistive tech. */
  variant?: "empty" | "error";
  /**
   * h1 when the state is the whole page, h2 when it replaces a section's content, h3 inside a
   * section, `p` when the page already has its headings and the state is a quiet notice. Defaults
   * to h1 for the page layout and h2 otherwise; a page-layout state under a page that already has
   * its own h1 (a basket, a checkout step) passes h2 so the page keeps one h1.
   */
  headingLevel?: "h1" | "h2" | "h3" | "p";
  className?: string;
};
/**
 * The empty state of the client workspace: the drawing on a warm-paper plate, a 20/28 title, a
 * sentence at reading line height and the action. Inline, it sits beside the text once the space
 * it sits in is 672px wide and stacks below that. As a page (`layout="page"`) it is a 5/7 grid
 * with a 4:3 plate, for not found and route errors; it carries the page's h1 unless told otherwise.
 *
 * The drawing (`text-lax-plate`) is in the foreground colour unless the product sets
 * `--lax-plate-ink`: Shop and lax.art set it to their accent, `--color-product-accent`; Bid
 * sets nothing.
 */
export declare function EmptyState({
  illustration,
  title,
  description,
  actions,
  control,
  whileYouWait,
  plate,
  layout,
  size,
  variant,
  headingLevel,
  className,
}: EmptyStateProps): import("react/jsx-runtime").JSX.Element;

// ---- packages/ui/src/lax/route-error-state.ts(x) ----
type RouteError = Error & {
  digest?: string;
};
/** One of the two ways out of a route error, for a product that draws its own buttons. */
export type RouteErrorAction =
  | {
      kind: "retry";
      priority: "primary";
      label: string;
      onClick: () => void;
    }
  | {
      kind: "home";
      priority: "secondary";
      label: string;
      href: string;
    };
export type RouteErrorStateProps = {
  /** What the route's `error.tsx` was given. Its `digest` becomes the reference line. */
  error: RouteError;
  /** The route's `reset`; "Try again" re-renders the segment. */
  reset: () => void;
  /** The product the page belongs to. It names the way home ("Go to the LAX Shop home page"). */
  product: LaxBrandProduct;
  /**
   * Sends the error to the app's error reporting (e.g. the app's `useReportRouteError` body),
   * once per error. An inline function is fine: a new callback on a re-render does not report the
   * same error again.
   */
  report?: (error: RouteError) => void;
  /** Where the way home goes. The product's home page by default. */
  homeHref?: string;
  /** Replaces the way home's label, for a product whose home is not a home page ("Go to my account"). */
  homeLabel?: string;
  /** The app's link component (e.g. `next/link`); a plain anchor when left out. */
  Link?: React.ElementType;
  /** Replaces "Something went wrong", for a failure the page can name. */
  title?: string;
  /**
   * Replaces the standard sentence, e.g. the error message in development. It wraps anywhere, so a
   * long unbroken token (a stack trace path) cannot push a phone screen sideways.
   */
  description?: React.ReactNode;
  /**
   * h1 by default: the state stands in for the page, so the h1 takes focus when it appears and
   * the screen reader reads it from there. h2 or h3 when it replaces one section of a page that
   * keeps its own h1: the page keeps focus, and the state is announced politely instead.
   */
  headingLevel?: "h1" | "h2" | "h3";
  /** Draws the actions with the product's own buttons. The kit's lax buttons when left out. */
  renderAction?: (action: RouteErrorAction) => React.ReactNode;
  className?: string;
};
/**
 * A client route that failed to render, in one wording for every client product (IDS-34):
 * "Something went wrong", the shared sentence, "Try again" and the way home, and a small
 * "Reference {digest}" line support can match to a log (CSW-51). The error is reported through
 * `report` so no route forgets to (CSW-50).
 *
 * One announcement rule (CSW-52): a full-page error (h1) moves focus to its heading, which
 * the screen reader then reads; a section error (h2, h3) is announced through a polite live
 * region that is mounted empty and filled after mount (a region mounted with its text is often
 * not read), with the title and sentence only, not the buttons. Neither is an assertive alert.
 *
 * The page form does not render a landmark: put it inside the route's `<main>` (the layout's, or
 * one of its own when the error replaces the whole page).
 */
export declare function RouteErrorState({
  error,
  reset,
  product,
  report,
  homeHref,
  homeLabel,
  Link,
  title,
  description,
  headingLevel,
  renderAction,
  className,
}: RouteErrorStateProps): import("react/jsx-runtime").JSX.Element;

// ---- packages/ui/src/lax/error-copy.ts(x) ----
/**
 * The one wording for error, not-found and unavailable states in every client product (CSW-48).
 * Contractions with curly apostrophes, no "Please", and one ending: "Try again in a moment."
 * A product's own page may say more, but the title, the ending and the actions come from here.
 */
/** The single ending for a failure the person can retry. */
export declare const TRY_AGAIN_IN_A_MOMENT = "Try again in a moment.";
export declare const ERROR_STATE_COPY: {
  /** The retry action, on every error state. */
  readonly retry: "Try again";
  /** A page, or the whole app, failed to render. */
  readonly error: {
    readonly title: "Something went wrong";
    readonly description: "We couldn’t load this page. Try again in a moment.";
  };
  /** The address matches no page. */
  readonly notFound: {
    readonly title: "We can’t find that page";
    readonly description: "The link may be mistyped, or the page may have moved.";
  };
  /** A service behind the page is down for now; the page itself is fine. */
  readonly unavailable: {
    readonly title: "This isn’t available right now";
    readonly description: "Something on our side isn’t responding. Try again in a moment.";
  };
};
/** The crash page's sentence, naming the product that failed: "We couldn’t load LAX Bid. …". */
export declare function errorPageDescription(product: LaxBrandProduct): string;
/**
 * The small line under a route error that support can match to a log: "Reference 3141592653".
 * The value is the digest Next gives the error.
 */
export declare function errorReferenceLine(digest: string): string;
/** The way out of an error page: "Go to the LAX Shop home page". */
export declare function homePageLinkLabel(product: LaxBrandProduct): string;

// ---- packages/ui/src/components/ui/status-badge.ts(x) ----
export type StatusBadgeTone =
  | "neutral"
  | "info"
  | "accepted"
  | "success"
  | "warning"
  | "danger"
  | "live";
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
export declare const STATUS_BADGE_DEFAULT_SHAPE: Readonly<
  Record<StatusBadgeTone, StatusBadgeShape>
>;
/**
 * One size: 20px tall, 12/16 sentence-case label at weight 500. The corner is the LAX badge
 * radius (4px) wherever the LAX system is loaded, and a pill elsewhere.
 */
export declare const statusBadgeVariants: (
  props?:
    | ({
        tone?: StatusBadgeTone | null | undefined;
      } & import("class-variance-authority/types").ClassProp)
    | undefined,
) => string;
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
export declare function StatusBadge({
  className,
  tone,
  shape,
  live,
  icon,
  onImage,
  children,
  ...props
}: StatusBadgeProps): import("react/jsx-runtime").JSX.Element;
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
export declare function defineStatusMap<T extends string>(
  map: Readonly<Record<T, StatusPresentation>>,
): (status: string) => StatusPresentation;
/** A domain status through its app's map. */
export declare function MappedStatusBadge({
  status,
  present,
  className,
}: {
  status: string;
  present: (status: string) => StatusPresentation;
  className?: string;
}): import("react/jsx-runtime").JSX.Element;

// ---- packages/ui/src/lax/count.ts(x) ----
/**
 * A count in full ("1,284"); above 99,999 in compact form ("312k", "1m") so a tab keeps its size.
 * The compact form is built here rather than with Intl's compact notation, whose suffix differs
 * between ICU versions ("128K" on some servers, "128k" in browsers) and broke hydration.
 */
export declare function formatCount(value: number): string;

// ---- packages/ui/src/lax/marker-chip.ts(x) ----
/**
 * A small neutral outlined chip that says where something happens ("Bidding on ATG"). It is not a
 * state: it is outlined, never filled, and never takes a status colour, so it cannot be read as a
 * second status pill beside the state pill. The words are the caller's.
 */
export declare function MarkerChip({
  children,
  outbound,
  className,
}: {
  children: string;
  /** The place is another site: draws the arrow, which is decoration (the words carry the meaning). */
  outbound?: boolean;
  className?: string;
}): import("react/jsx-runtime").JSX.Element;

// ---- packages/ui/src/lax/fact-list.ts(x) ----
export type Fact = {
  label: string;
  value: React.ReactNode;
};
/**
 * A short list of labelled facts, as a valid description list: every row is a `div` holding one
 * `dt` and one `dd`. The label sits beside the value from 448px up and above it below that, with a
 * hairline between rows. For catalogue details, terms and summaries that are read, not scanned.
 */
export declare function FactList({
  facts,
  className,
}: {
  facts: readonly Fact[];
  className?: string;
}): import("react/jsx-runtime").JSX.Element | null;

// ---- packages/ui/src/lax/metric-cell.ts(x) ----
export type { MetricTone } from "./sparkline.js";
export type MetricComparison = {
  /** The change, formatted: "12%". Shown in the chip beside the trend. */
  text: string;
  direction: "up" | "down" | "flat";
  /** Whether the change is good news. The arrow carries the direction; colour only backs it up. */
  tone?: "positive" | "negative" | "neutral";
  /** What the change is measured against: "vs previous 30 days". Spoken, and shown on hover. */
  basis?: string;
};
export type Metric = {
  id: string;
  label: string;
  /** Already formatted, in full: "£1,250.00", never "£1.2k". Null when unknown: shows "—". */
  value: React.ReactNode | null;
  /**
   * What a missing value means, in words: "Nothing sold yet this year". Shown instead of the
   * dash, so a figure with no data never reads as a zero or a blank.
   */
  emptyText?: string;
  /** A 14px icon before the label, drawn in the metric's tone. */
  icon?: React.ReactNode;
  /**
   * What the number means for the person reading it: `attention` and `critical` mark work waiting
   * or something wrong, `positive` good news. Colours the icon and a top accent, and is spoken for `attention` and `critical`;
   * the trend line stays in ink.
   */
  tone?: MetricTone;
  comparison?: MetricComparison;
  /** A recent series behind the number, oldest first (e.g. one value a day). Real data only. */
  trend?: readonly number[];
  /** What the trend counts, shown on hover: "Lots ended each day, last 30 days". */
  trendLabel?: string;
  /** The list filtered to the records behind the number; the whole cell becomes the link. */
  href?: string;
};
/** A record page adds a short context line under the value. */
export type MetricCellItem = Metric & {
  /** "3 need photos", "Incl. buyer's premium". */
  hint?: React.ReactNode;
  hintTone?: "neutral" | "positive" | "negative";
};
/**
 * The figure's size step. Montserrat figures are wide (about 6.65px per px of size for
 * "£261,900.00"), so every step starts small and grows only when its cell has room for the
 * figure plus the padding the cell actually has, so the figure is never wider than its room, even
 * two across at 375px. Staff cells pad 16px a side. Client cells pad 16px on phones and 24px from
 * 640px up, and their steps follow it. `display` (24px) is for the staff Overview strip only;
 * record pages and lists keep `default` (20px). Client pages grow on to 28px.
 */
export type MetricFigureSize = "default" | "display";
export declare function isLongMetricValue(value: React.ReactNode | null | undefined): boolean;
/** The change as a chip: arrow and figure on a tinted ground, with the full sentence spoken. */
export declare function MetricDelta({
  comparison,
  className,
}: {
  comparison: MetricComparison;
  className?: string;
}): import("react/jsx-runtime").JSX.Element;
/**
 * One number in a metric strip, a record's stat grid or the client's "At a glance" figures. The label (with an optional icon) sits over
 * the value; when there is a change or a trend they sit on the right, the chip above a small line
 * chart. Narrow cells (phones, four across a sidebar layout) stack the chip under the value and
 * drop the chart, so a number is never squeezed. With `href` the whole cell links to the list
 * behind the number. The figure is Montserrat semibold: 20px in staff cells (24px for the Overview
 * strip) and up to 28px in the client workspace, where the cell has 20px by 24px of padding
 * since it is the only figure surface clients see.
 */
export declare function MetricCell({
  item,
  Link,
  size,
  className,
}: {
  item: MetricCellItem;
  Link?: LinkComponent | undefined;
  size?: MetricFigureSize;
  className?: string;
}): import("react/jsx-runtime").JSX.Element;
/** A metric cell's placeholder at its final size, including the trend's box. */
export declare function MetricCellSkeleton({
  trend,
  size,
}: {
  trend?: boolean;
  size?: MetricFigureSize;
}): import("react/jsx-runtime").JSX.Element;

// ---- packages/ui/src/lax/metric-change.ts(x) ----
/**
 * The change between two periods as a metric comparison: "12%" up or down, toned by whether a rise
 * is good news. Returns nothing when there is no earlier figure to compare with, since a change
 * from zero has no meaningful percentage.
 */
export declare function metricChange({
  current,
  prior,
  basis,
  rise,
}: {
  current: number;
  prior: number;
  /** "vs previous 30 days". */
  basis: string;
  /** Whether a rise is good news (`good`), bad news (`bad`) or neither. */
  rise?: "good" | "bad" | "neutral";
}): MetricComparison | undefined;

// ---- packages/ui/src/lax/sparkline.ts(x) ----
export type MetricTone = "neutral" | "positive" | "attention" | "critical";
/** The points of the line, scaled to the box. Zero sits on the baseline unless values go below it. */
export declare function sparklinePoints(
  values: readonly number[],
  width: number,
  height: number,
): Array<[number, number]>;
/**
 * A small line chart of a recent series, for a metric cell: a 1.5px line, a soft fill under it and
 * the latest point marked, all in ink. A metric's tone is not drawn here: the cell shows it on the
 * change chip, the icon and the top bar, and says it in words. Decorative; the cell states the
 * number and its change in words.
 * Renders nothing for fewer than two points, so a metric without history keeps its space.
 */
export declare function Sparkline({
  values,
  width,
  height,
  className,
}: {
  values: readonly number[];
  width?: number;
  height?: number;
  className?: string;
}): import("react/jsx-runtime").JSX.Element | null;
/** The sparkline's placeholder while numbers load: the same box, a wave on the shared skeleton. */
export declare function SparklineSkeleton({
  width,
  height,
  className,
}: {
  width?: number;
  height?: number;
  className?: string;
}): import("react/jsx-runtime").JSX.Element;

// ---- packages/ui/src/lax/dashboard-eyebrow.ts(x) ----
export type DashboardEyebrowProps = {
  /**
   * The moment whose London calendar day is shown. Compute `now` once per request in the server
   * component (or loader) and pass it down; never call `new Date()` in a client file, because the
   * server and the browser can disagree around midnight and hydration would mismatch. Keep the
   * page dynamic (not statically cached), or the day would be frozen at build or cache time.
   */
  date: Date;
  className?: string;
};
/**
 * The masthead line above a dashboard's `h1`: "Wednesday 9 December", the London day. A quiet
 * label, not a heading, so it is a plain paragraph and the title stays the page's only `h1`.
 * 12/16 in staff density, 13/16 on client pages; both read `data-lax-density` from the shell.
 */
export declare function DashboardEyebrow({
  date,
  className,
}: DashboardEyebrowProps): import("react/jsx-runtime").JSX.Element;

// ---- packages/ui/src/lax/file-attachment.ts(x) ----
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
export declare function FileAttachment({
  name,
  href,
  kind,
  size,
  note,
  thumbnailUrl,
  className,
}: FileAttachmentProps): import("react/jsx-runtime").JSX.Element;

// ---- packages/ui/src/lax/density.ts(x) ----
export type { LaxDensity } from "./density-attributes.js";
/**
 * Gives everything inside the shell's density. The shell also spreads `laxDensityAttributes` on
 * its root, which the density tokens and the `in-data-[lax-density=…]` variants read; this
 * context reaches the portalled layers, since a menu or dialog rendered at the end of `<body>`
 * sits outside that attribute.
 */
export declare function LaxDensityProvider({
  density,
  children,
}: {
  density: LaxDensity;
  children: React.ReactNode;
}): import("react/jsx-runtime").JSX.Element;
/** The density set by the nearest `LaxDensityProvider`, if any. */
export declare function useLaxDensity(): LaxDensity | undefined;
/**
 * Props for a portalled layer (menu, tooltip, dialog, toast): it is LAX UI (font, icon stroke)
 * and keeps the density of the place it was opened from.
 */
export declare function useLayerAttributes(): {
  "data-lax-ui": "";
  "data-lax-density"?: LaxDensity;
};

// ---- packages/ui/src/lax/density-attributes.ts(x) ----
/**
 * The two audiences of the LAX system. They share every token and differ only in type step,
 * control height, row height and a few element sizes: staff scan tables all day, clients read
 * sentences, often on phones, and make fewer, costlier taps.
 */
export type LaxDensity = "staff" | "client";
/** The attribute a shell or a stand-alone region spreads on its root element. */
export declare function laxDensityAttributes(density: LaxDensity): {
  "data-lax-density": LaxDensity;
};

// ---- packages/ui/src/lax/global-error-page.ts(x) ----
export type GlobalErrorPageProps = {
  /** The product that failed. It names the sentence and the way home ("Go to the LAX Bid home page"). */
  product: LaxBrandProduct;
  /**
   * "Try again". Usually the `reset` that Next gives `app/global-error.tsx`; an app whose root
   * layout reads the server may pass a full reload instead.
   */
  reset: () => void;
  /** The product's home page. A plain anchor, so the way home is a full page load. */
  homeHref?: string;
  /** Replaces the standard sentence, e.g. the error message in development. */
  description?: string;
  /**
   * Classes for `<html>`, for the app's `next/font` variables (`--font-montserrat` and
   * `--font-outfit`). Without them the page falls back to the brand stacks.
   *
   * The classes alone do not load the fonts. Next emits the `@font-face` rules with the CSS of the
   * module that calls `next/font`, and `global-error.tsx` replaces the root layout, so the root
   * layout's font module never reaches this page. `app/global-error.tsx` must import the app's font
   * objects itself (e.g. `import { montserrat, outfit } from "./fonts"`) and pass
   * `` `${montserrat.variable} ${outfit.variable}` `` here; otherwise the page ships in the fallback
   * stack.
   */
  htmlClassName?: string;
  /**
   * The visitor's saved LAX theme, when they chose one. The root layout's theme bootstrap never
   * runs on this page, so an app with a theme switch reads the saved choice on the client (e.g.
   * `readLaxTheme()`) and passes it here. Without it the page follows the device's setting.
   */
  scheme?: "light" | "dark" | undefined;
};
/**
 * The crash page every client product shows when its root layout fails (`app/global-error.tsx`).
 * That page replaces the root layout, so none of the app's stylesheets, fonts or theme reach it:
 * everything it needs is inline here. It follows the device's light or dark setting, or the
 * visitor's saved theme when the app passes `scheme`.
 *
 * It draws the plain LAX mark, says what failed, and offers "Try again" and the way home. The
 * landmark is a plain `<main>`; the live region is an inner wrapper, so landmark navigation and
 * the skip link still find the main content. Reporting the error stays with the app.
 */
export declare function GlobalErrorPage({
  product,
  reset,
  homeHref,
  description,
  htmlClassName,
  scheme,
}: GlobalErrorPageProps): import("react/jsx-runtime").JSX.Element;

// ---- packages/ui/src/lax/return-focus.ts(x) ----
/**
 * Returns focus to whatever opened an overlay once it closes. Dialogs and sheets open from
 * state rather than from a trigger element, so without this focus would fall back to the page
 * body and keyboard users would lose their place. Pass the result as `onCloseAutoFocus`.
 */
export declare function useReturnFocus(
  open: boolean,
  /**
   * Where focus goes when the element that opened the overlay is gone or nothing was focused,
   * e.g. the overlay opened from a keyboard shortcut or the list re-rendered its rows.
   */
  fallback?: () => HTMLElement | null,
): (event: Event) => void;

// ---- packages/ui/src/lax/return-focus-target.ts(x) ----
/**
 * The element focus should go back to when an overlay closes. A menu item that opened the
 * overlay disappears with its menu, so focus goes back to the button that opened the menu.
 */
export declare function returnFocusTarget(active: Element | null): HTMLElement | null;

// ---- packages/ui/src/lax/tabs-fit.ts(x) ----
/** Width assumed for the "More" button until it has been rendered and measured. */
export declare const ESTIMATED_MORE_WIDTH = 76;
/**
 * Which tabs fit on one line. The active tab always stays visible, taking the place of the last
 * one that fits; the rest go into "More", whose measured width (`moreWidth`) is kept free. Before
 * the first measurement (and where nothing can be measured) every tab shows.
 */
export declare function fitViewTabs(
  widths: readonly number[],
  available: number,
  activeIndex: number,
  gap?: number,
  moreWidth?: number,
): {
  visible: number[];
  overflow: number[];
};

// ---- packages/ui/src/lax/helpers.ts(x) ----
/**
 * The LAX system's plain values: formatters, class lists and constants, with no "use client".
 * Server components import them from here (`@auction/ui/lax/helpers`). The `@auction/ui/lax`
 * barrel re-exports the same modules, so client code may use either.
 *
 * A value exported from a "use client" module is a client reference on the server: calling it
 * there fails ("Attempted to call formatCount() from the server"). Keep every value that is not a
 * component or a hook in a plain module like these; `client-boundary.test.ts` enforces it.
 */
export { buttonVariants } from "./button-variants.js";
export { formatCount } from "./count.js";
export { filterChipClass } from "./filter-chip-class.js";
export { laxDensityAttributes } from "./density-attributes.js";
export type { LaxDensity } from "./density-attributes.js";
export {
  STATUS_BADGE_DEFAULT_SHAPE,
  STATUS_BADGE_TONE_CLASSES,
  defineStatusMap,
  humanizeStatus,
  statusBadgeVariants,
} from "../components/ui/status-badge.js";
export { isLongMetricValue } from "./metric-cell.js";
export { metricChange } from "./metric-change.js";
export { sparklinePoints } from "./sparkline.js";
export { returnFocusTarget } from "./return-focus-target.js";
export { shortcutKeyCaps } from "./shortcut-key-caps.js";
export { fieldBox, readOnlyBox, tooltipClass } from "./styles.js";
export { fitViewTabs } from "./tabs-fit.js";
export { splitTokens } from "./token-split.js";
export { TOAST_DURATION_MS, UNDO_TOAST_DURATION_MS } from "./toast-durations.js";
