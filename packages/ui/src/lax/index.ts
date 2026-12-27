/**
 * The LAX system primitives: one set of elements for the staff tools (LAX Admin, Bid admin) and
 * the client workspace, on the shared tokens in `@auction/branding/lax-system.css`. Each reads the
 * density its shell sets (`data-lax-density`, `LaxDensityProvider`): staff and client share every
 * token and differ only in type step, control height and a few element sizes.
 *
 * `@auction/staff-ui` re-exports these under its staff names and keeps only staff-only parts.
 */
export { LaxDensityProvider, useLaxDensity, useLayerAttributes } from "./density.js";
export { laxDensityAttributes } from "./density-attributes.js";
export type { LaxDensity } from "./density-attributes.js";
export { PlainLink } from "./link.js";
export type { LinkComponent, LinkProps } from "./link.js";
export { TextLink } from "./text-link.js";
export type { TextLinkProps } from "./text-link.js";
export { InlineTextLink } from "./inline-text-link.js";
export type { InlineTextLinkProps } from "./inline-text-link.js";
export { Button } from "./button.js";
export { ButtonLink } from "./button-link.js";
export type { ButtonLinkProps } from "./button-link.js";
export { buttonVariants } from "./button-variants.js";
export type { ButtonProps } from "./button.js";
export { ReasonTooltip, Tooltip, TooltipProvider } from "./tooltip.js";
export {
  fieldBox,
  pageTitleClass,
  readOnlyBox,
  textLinkClass,
  textLinkInlineClass,
  tooltipClass,
} from "./styles.js";
export { Kbd, ShortcutKeys } from "./kbd.js";
export { MAIN_ID, SkipLink } from "./skip-link.js";
export { shortcutKeyCaps } from "./shortcut-key-caps.js";
export { KeyboardShortcutsDialog } from "./shortcuts-dialog.js";
export type {
  KeyboardShortcutsDialogProps,
  ShortcutGroup,
  ShortcutItem,
} from "./shortcuts-dialog.js";
export { Field, FieldError, ReadOnlyView, useField, useReadOnlyView } from "./field.js";
export type { FieldProps } from "./field.js";
export { FieldRow } from "./field-row.js";
export type { FieldRowProps } from "./field-row.js";
export { ErrorSummary } from "./error-summary.js";
export type { ErrorSummaryItem, ErrorSummaryProps } from "./error-summary.js";
export { SUMMARY_MIN_FIELDS, formShowsSummary } from "./form-errors-rule.js";
export { useFormErrors } from "./use-form-errors.js";
export type { FormErrors } from "./use-form-errors.js";
export { TextArea, TextInput } from "./input.js";
export { MoneyInput } from "./money-input.js";
export { PasswordInput } from "./password-input.js";
export { TokenInput } from "./token-input.js";
export { splitTokens } from "./token-split.js";
export type { TokenInputProps } from "./token-input.js";
export type { TextAreaProps, TextInputProps } from "./input.js";
export type { MoneyInputProps } from "./money-input.js";
export type { PasswordInputProps } from "./password-input.js";
export { NativeSelect } from "./native-select.js";
export type { NativeSelectOption, NativeSelectProps } from "./native-select.js";
export {
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuNote,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "./menu.js";
export {
  Count,
  OverflowTabs,
  SecondaryTabNav,
  SegmentedControl,
  SegmentedLinks,
  TabNav,
} from "./tab-nav.js";
export { FilterChip, FilterChipLink, RemovableFilterChip } from "./filter-chip.js";
export { filterChipClass } from "./filter-chip-class.js";
export type {
  FilterChipLinkProps,
  FilterChipProps,
  RemovableFilterChipProps,
} from "./filter-chip.js";
export { Tabs } from "./tabs.js";
export type { TabPanelItem } from "./tabs.js";
export { formatCount, formatExactCount } from "./count.js";
export { fitViewTabs } from "./tabs-fit.js";
export type { CountTone, SegmentOption, TabNavItem } from "./tab-nav.js";
export { Meter } from "./meter.js";
export type { MeterProps } from "./meter.js";
export { ProgressBar } from "./progress-bar.js";
export type { ProgressBarProps } from "./progress-bar.js";
export { Popover, PopoverAnchor, PopoverClose, PopoverContent, PopoverTrigger } from "./popover.js";
export type { PopoverContentProps } from "./popover.js";
export { Combobox } from "./combobox.js";
export type { ComboboxOption, ComboboxProps } from "./combobox.js";
export { InlineActionMenu } from "./inline-action-menu.js";
export type { InlineActionMenuItem, InlineActionMenuProps } from "./inline-action-menu.js";
export { RadioCardGroup } from "./radio-card-group.js";
export type { RadioCardGroupProps, RadioCardOption } from "./radio-card-group.js";
export { DateInput, TimeInput } from "./date-input.js";
export type { DateInputProps, TimeInputProps } from "./date-input.js";
export { Slider } from "./slider.js";
export type { SliderProps } from "./slider.js";
export { SelectMenu } from "./select-menu.js";
export type { SelectMenuOption, SelectMenuProps } from "./select-menu.js";
export { Checkbox } from "./checkbox.js";
export type { CheckboxProps } from "./checkbox.js";
export { Switch } from "./switch.js";
export type { SwitchProps } from "./switch.js";
// A notice with a close button is `DismissibleNotice` from "@auction/ui/lax/dismissible-notice", for the same reason.
export { Notice } from "./notice.js";
export type { NoticeTone } from "./notice.js";
export { Toaster } from "./toaster.js";
export { TOAST_DURATION_MS, UNDO_TOAST_DURATION_MS } from "./toast-durations.js";
// `notify` and `createNotify` are imported from "@auction/ui/lax/notify" and "@auction/ui/lax/notify-core",
// and `PageSkeleton` from "@auction/ui/lax/page-skeleton": the toast helper binds the toast library, and
// neither belongs in the start-up script of a page that only imports this barrel for something else.
export type {
  Notify,
  NotifyAction,
  NotifyOptions,
  NotifyPromiseMessages,
  NotifyRunner,
  ToastApi,
} from "./notify-core.js";
export { Skeleton } from "./skeleton.js";
export type { PageSkeletonProps, PageSkeletonVariant } from "./page-skeleton.js";
export { FactList } from "./fact-list.js";
export type { Fact } from "./fact-list.js";
// DashboardEyebrow is imported from "@auction/ui/lax/dashboard-eyebrow" only. Exporting it here would pull the
// masthead date code into every client bundle that imports this barrel (the Bid home page among them).
export { MetricCell, MetricCellSkeleton, MetricDelta, isLongMetricValue } from "./metric-cell.js";
export type {
  Metric,
  MetricCellItem,
  MetricComparison,
  MetricFigureSize,
} from "./metric-cell.js";
export { metricChange } from "./metric-change.js";
export { Sparkline, SparklineSkeleton, sparklinePoints } from "./sparkline.js";
export type { MetricTone } from "./sparkline.js";
export {
  MappedStatusBadge,
  STATUS_BADGE_DEFAULT_SHAPE,
  STATUS_BADGE_TONE_CLASSES,
  StatusBadge,
  defineStatusMap,
  humanizeStatus,
  statusBadgeVariants,
} from "./status-badge.js";
export type {
  StatusBadgeProps,
  StatusBadgeShape,
  StatusBadgeTone,
  StatusPresentation,
} from "./status-badge.js";
export { Dialog, DialogClose } from "./dialog.js";
export type { DialogPlacement, DialogProps } from "./dialog.js";
export { Drawer, DrawerDescription, DrawerTitle } from "./drawer.js";
export type { DrawerProps, DrawerSide } from "./drawer.js";
export { ConfirmDialog } from "./confirm-dialog.js";
export type { ConfirmDialogProps, ConfirmDialogTone } from "./confirm-dialog.js";
export { PresetCards } from "./preset-cards.js";
export type { PresetOption } from "./preset-cards.js";
export { SelectionBar } from "./selection-bar.js";
export { ToggleRow } from "./toggle-row.js";
export type { ToggleRowProps } from "./toggle-row.js";
export { EmptyState } from "./empty-state.js";
export {
  ERROR_STATE_COPY,
  TRY_AGAIN_IN_A_MOMENT,
  errorPageDescription,
  errorReferenceLine,
  homePageLinkLabel,
} from "./error-copy.js";
export { GLOBAL_ERROR_PAGE_COLORS } from "./global-error-page-colors.js";
export { GlobalErrorPage } from "./global-error-page.js";
export type { GlobalErrorPageProps } from "./global-error-page.js";
export { RouteErrorState } from "./route-error-state.js";
export type { RouteErrorAction, RouteErrorStateProps } from "./route-error-state.js";
export { FileAttachment } from "./file-attachment.js";
export type { FileAttachmentProps } from "./file-attachment.js";
export { FileDropzone } from "./file-dropzone.js";
export type { FileDropzoneProps } from "./file-dropzone.js";
export { checkFiles, fileMatchesAccept, formatFileLimit } from "./file-dropzone-limits.js";
export type { FileRejection } from "./file-dropzone-limits.js";
export { FilePickerButton } from "./file-picker-button.js";
export type { FilePickerButtonProps } from "./file-picker-button.js";
export type { EmptyStateProps } from "./empty-state.js";
// An empty state with the one-action rule is `EmptyStateWithAction` from "@auction/ui/lax/empty-state-action".
export type { EmptyStateAction, EmptyStateContext } from "./empty-state-action.js";
export {
  FilterButton,
  FilterChips,
  FilterSheet,
  ListSearch,
  ListToolbar,
  ShowingCount,
  SortMenu,
} from "./list-toolbar.js";
export type {
  AppliedFilter,
  ListSearchProps,
  ListToolbarProps,
  SortOption,
} from "./list-toolbar.js";
export { ExportSheet } from "./export-sheet.js";
export type { ExportRequest, ExportScope, ExportSheetProps } from "./export-sheet.js";
export { SearchPalette, useSearchPaletteShortcut } from "./search-palette.js";
export type { PaletteGroup, PaletteItem, SearchPaletteProps } from "./search-palette.js";
export { useReturnFocus } from "./return-focus.js";
export { returnFocusTarget } from "./return-focus-target.js";
export { RecordList, RecordRow, RecordRowMedia } from "./record-row.js";
export type {
  RecordFigure,
  RecordListProps,
  RecordRowMediaProps,
  RecordRowProps,
} from "./record-row.js";
export { CardHeader } from "./card-header.js";
export { ListCard } from "./list-card.js";
export { SettingsGroup } from "./settings-group.js";
export { Surface } from "./surface.js";
export type { SurfaceProps } from "./surface.js";
export { Stepper, StepperProgress } from "./stepper.js";
export type { StepperProgressProps, StepperProps, StepperStep } from "./stepper.js";
export { StepperContext, StepperNav } from "./stepper-nav.js";
export type { StepperContextProps, StepperNavProps } from "./stepper-nav.js";
export {
  COUNTDOWN_DATE_BEYOND_MS,
  COUNTDOWN_SECONDS_WITHIN_MS,
  countdownNextChangeMs,
  formatCountdown,
} from "./countdown-format.js";
export { Countdown } from "./countdown.js";
export type { CountdownProps, CountdownUrgency } from "./countdown.js";
export { Disclosure, DisclosureGroup, DisclosureItem } from "./disclosure.js";
export type { DisclosureGroupProps, DisclosureItemProps, DisclosureProps } from "./disclosure.js";
export { Pagination, paginationItems } from "./pagination.js";
export type { PaginationItem, PaginationProps } from "./pagination.js";
export { LAX_ILLUSTRATION_NAMES, LaxIllustration } from "./illustration.js";
export type {
  LaxIllustrationName,
  LaxIllustrationProps,
  LaxIllustrationSize,
} from "./illustration.js";
export { DOT_PILL_STATUSES, dotPillStatus, presentDotPill } from "./status-presets.js";
export { SenderIdentity } from "./sender-identity.js";
export type { SenderIdentityProps } from "./sender-identity.js";
