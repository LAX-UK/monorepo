// Tokens
export * from "./tokens.js";
export { cn } from "./lib/cn.js";
export {
  StaffProductProvider,
  staffProductAccent,
  useStaffLayer,
  useStaffProduct,
} from "./lib/staff-layer.js";
export type { StaffLayerAttributes, StaffProductAccent } from "./lib/staff-layer.js";
export { formatGbp, formatPenceAsPounds, parsePoundsToPence, readCookie } from "@auction/ui";
export type { ParsedPence } from "@auction/ui";
export { toDecimalAmount } from "@auction/ui/lib/money-parse";
export { formatBpsAsPercent, formatStaffPercent } from "./lib/percent.js";
export {
  formatStaffDate,
  formatStaffDateTime,
  formatStaffDateWithYear,
  formatStaffExportDate,
  formatStaffMoney,
  formatStaffMoneyRange,
  formatStaffWholeMoney,
  formatStaffRoles,
  formatStaffRelative,
  formatStaffTime,
  formatStaffTimeOrDateTime,
  formatStaffNumber,
  staffShortDateFormat,
} from "./lib/format.js";

// Primitives
export { StaffButton, staffButtonVariants } from "./primitives/button.js";
export type { StaffButtonProps } from "./primitives/button.js";
export { StaffButtonLink } from "./primitives/button-link.js";
export type { StaffButtonLinkProps } from "./primitives/button-link.js";
export { HoldButton } from "./primitives/hold-button.js";
export type { HoldButtonProps } from "./primitives/hold-button.js";
export { Kbd, ShortcutKeys, TextArea, TextInput } from "@auction/ui/lax";
export type { TextAreaProps, TextInputProps } from "@auction/ui/lax";
export {
  ChoiceRow,
  DisabledReason,
  StaffCheckbox,
  StaffRadio,
  StaffRadioGroup,
  StaffSwitch,
  choiceReasonId,
} from "./primitives/choice.js";
export type { StaffSwitchProps } from "./primitives/choice.js";
export {
  StaffMenu,
  StaffMenuContent,
  StaffMenuItem,
  StaffMenuLabel,
  StaffMenuNote,
  StaffMenuRadioGroup,
  StaffMenuRadioItem,
  StaffMenuSeparator,
  StaffMenuTrigger,
  StaffTooltip,
  StaffTooltipProvider,
} from "./primitives/menu.js";
export {
  Count,
  OverflowTabs,
  SecondaryTabNav,
  SegmentedControl,
  TabNav,
} from "@auction/ui/lax";
export type { CountTone, SegmentOption, TabNavItem } from "@auction/ui/lax";

// Display
export {
  MappedStatusBadge,
  StatusBadge,
  defineStatusMap,
  humanizeStatus,
} from "@auction/ui/lax";
export type { StatusPresentation } from "@auction/ui/lax";
export { STAFF_STATUS_TONES, staffStatusTone } from "./lib/staff-status-tones.js";
export type { StaffStatusFamily, StaffStatusOf } from "./lib/staff-status-tones.js";
export { StaffStatusBadge } from "./display/staff-status-badge.js";
export { COPY_CONFIRMATION_MS, CopyButton, CopyableId } from "./display/copy-button.js";
export { StatusDetailsButton } from "./display/status-details.js";
export type { StatusDetailsButtonProps } from "./display/status-details.js";
export { KeyValueList } from "./display/key-value-list.js";
export {
  EARLIER_AGREEMENT_VERSION,
  SUPERSEDED_AGREEMENT,
  SettlementBreakdown,
  SupersededAgreement,
  agreementLabel,
  agreementVersionTag,
  sellerReceivesLabel,
  settlementStatusLabel,
} from "./display/settlement-breakdown.js";
export type {
  SettlementBreakdownFigures,
  SettlementBreakdownProps,
  SettlementBreakdownStatus,
  SettlementPremium,
  SettlementRateSource,
  SettlementVat,
} from "./display/settlement-breakdown.js";
export { Notice } from "@auction/ui/lax";
export { RecordImage } from "./display/record-image.js";
export { StaffPicture, StaffPicturePlaceholder } from "./display/staff-picture.js";
export { useImageFailed } from "@auction/ui/hooks/use-image-failed";
export { RecordThumbnail } from "./display/record-thumbnail.js";
export { ImageGallery, type ImageGalleryItem } from "./display/image-gallery.js";
export { StatGrid } from "./display/stat-grid.js";
export type { StatItem } from "./display/stat-grid.js";
export type { KeyValueItem } from "./display/key-value-list.js";
export { Timeline } from "./display/timeline.js";
export { SourceMark, SourcedField } from "./display/sourced-field.js";
export type { SourcedFieldProps } from "./display/sourced-field.js";
export {
  FROM_ZOHO_SOURCE,
  FromZohoSection,
  NOT_IN_ZOHO_YET,
  OPEN_IN_ZOHO_HINT,
  OPEN_IN_ZOHO_LABEL,
  OpenInZohoButton,
  openInZohoState,
} from "./display/open-in-zoho.js";
export type { OpenInZohoState } from "./display/open-in-zoho.js";
export {
  HOLD_CARD_TITLE,
  HOLD_CLEARS_BY,
  HoldCard,
  holdCardIntro,
  oldestOpenedAt,
} from "./display/hold-card.js";
export type { HoldReason, HoldWaitsFor } from "./display/hold-card.js";
export { ConflictCard } from "./display/conflict-card.js";
export { ACCEPT_ZOHO_LABEL, KEEP_LAX_LABEL, joinLabels } from "./display/zoho-kit-copy.js";
export type { ConflictDecision } from "./display/zoho-kit-copy.js";
export {
  CatalogueChangeView,
  CatalogueChanges,
  UPDATE_FAILED_MESSAGE,
} from "./display/catalogue-changes.js";
export type { CatalogueChange, CatalogueChangeViewProps } from "./display/catalogue-changes.js";
export { ChangesTable } from "./display/changes-table.js";
export type { ChangesRow } from "./display/changes-table.js";
export { WhereItIsChip, WhereItIsSection } from "./display/where-it-is.js";
export type { WhereItIsChipSpec, WhereItIsSectionProps } from "./display/where-it-is.js";
export { MessageThread } from "./display/message-thread.js";
export { FileMetadataList } from "./display/file-metadata-list.js";
export type { FileMetadataItem, FileMetadataListProps } from "./display/file-metadata-list.js";
export type {
  MessageThreadProps,
  ThreadAttachment,
  ThreadDivider,
  ThreadEvent,
  ThreadEventIcon,
  ThreadItem,
  ThreadMessage,
  ThreadTime,
} from "./display/message-thread.js";
export { RelativeTime } from "./display/relative-time.js";
export { TextLink } from "./display/text-link.js";
export { InlineTextLink } from "@auction/ui/lax";
export { AttentionList } from "./display/attention-list.js";
export { ListFooter } from "./display/list-chrome.js";
export { LinkList } from "./display/link-list.js";
export type { LinkListItem } from "./display/link-list.js";
export { IssueList } from "./display/issue-list.js";
export { Checklist } from "./display/checklist.js";
export { StepList } from "./display/step-list.js";
export type { StepItem, StepState } from "./display/step-list.js";
export type { ChecklistItem } from "./display/checklist.js";
export type { IssueItem } from "./display/issue-list.js";
export type { AttentionFooter, AttentionItem } from "./display/attention-list.js";
export {
  LIVE_SALE_BANNER_MAX,
  LiveDot,
  LiveSaleBanner,
  busiestFirst,
  formatLiveCountdown,
  liveSaleFigures,
  liveLotStatus,
  liveSaleStatus,
} from "./display/live-sale-banner.js";
export { HomePieceError } from "./display/home-piece-states.js";
export type { HomePieceState } from "./display/home-piece-states.js";
export type { LiveSale } from "./display/live-sale-banner.js";
export { AGENDA_TIMELINE_MAX, AgendaTimeline } from "./display/agenda-timeline.js";
export type { AgendaEvent } from "./display/agenda-timeline.js";
export { ProgressList, ProgressListRow } from "./display/progress-list-row.js";
export type { ProgressListRowProps } from "./display/progress-list-row.js";
export type { TimelineEvent, UndatedTimelineEvent } from "./display/timeline.js";
export {
  AccessDeniedState,
  EmptyState,
  ErrorState,
  NoResultsState,
  NotFoundState,
  Section,
  SectionSkeleton,
  Skeleton,
  ViewOnlyBadge,
} from "./display/states.js";
export { loadFailedTitle } from "./display/load-failed.js";
export { RouteErrorState } from "./display/route-error-state.js";
export type { RouteErrorStateProps } from "./display/route-error-state.js";
export { DashboardEyebrow, DashboardEyebrowSkeleton } from "@auction/ui/lax/dashboard-eyebrow";
export type { DashboardEyebrowProps } from "@auction/ui/lax/dashboard-eyebrow";
export { METRIC_STRIP_MAX, MetricStrip } from "./display/metric-strip.js";

// Charts and KPI tiles
export * from "./charts/index.js";
export {
  MetricCell,
  MetricDelta,
  Sparkline,
  SparklineSkeleton,
  metricChange,
} from "@auction/ui/lax";
export type {
  Metric,
  MetricCellItem,
  MetricComparison,
  MetricFigureSize,
  MetricTone,
} from "@auction/ui/lax";
export { ProgressBar, type ProgressTone } from "./display/progress-bar.js";
export type { AttentionStripItem } from "./display/attention-strip.js";

// Forms
export { Field, FieldError, useField as useStaffField } from "@auction/ui/lax";
export type { FieldProps } from "@auction/ui/lax";
export { useFormErrors } from "@auction/ui/lax/use-form-errors";
export { MoneyInput } from "./forms/money-input.js";
export { DateInput, DateTimeInput } from "./forms/date-input.js";
export type { DateInputProps, DateTimeInputProps } from "./forms/date-input.js";
export {
  formatStaffCalendarDay,
  formatStaffDay,
  isoToLondonWallTime,
  londonWallTimeToIso,
  nextExistingWallTime,
  wallTimeToIso,
} from "./forms/staff-dates.js";
export {
  UnsavedChangesDialog,
  UnsavedChangesGuard,
  confirmDiscardChanges,
  useBeforeUnloadGuard,
  useUnsavedChanges,
} from "./forms/unsaved-changes.js";
export type { UnsavedChangesOptions, UnsavedChangesState } from "./forms/unsaved-changes.js";
export { FileDropzone } from "./forms/file-dropzone.js";
export { FocalPointPicker } from "./forms/focal-point-picker.js";
export type { FocalPointPickerProps } from "./forms/focal-point-picker.js";
export { describeFocal } from "./forms/focal-point.js";
export type { FocalPoint } from "./forms/focal-point.js";
export { MessageComposer } from "./forms/message-composer.js";
export type {
  ComposerAttachment,
  ComposerMode,
  MessageComposerProps,
} from "./forms/message-composer.js";
export type { FileDropzoneProps } from "./forms/file-dropzone.js";
export { MediaGrid } from "./forms/media-grid.js";
export type { MediaGridItem, MediaGridProps } from "./forms/media-grid.js";
export { UploadQueue } from "./forms/upload-queue.js";
export type { UploadQueueItem } from "./forms/upload-queue.js";
export type { MoneyInputProps } from "./forms/money-input.js";
export { PercentInput } from "./forms/percent-input.js";
export type { PercentInputProps } from "./forms/percent-input.js";
export { EnumSelect } from "./forms/enum-select.js";
export type { EnumOption, EnumSelectProps } from "./forms/enum-select.js";
export { EntityPicker } from "./forms/entity-picker.js";
export { CommandMenu } from "./forms/command-menu.js";
export type { CommandMenuGroup, CommandMenuItem, CommandMenuProps } from "./forms/command-menu.js";
export type { EntityOption, EntityPickerProps } from "./forms/entity-picker.js";
export { EntityMultiPicker } from "./forms/entity-multi-picker.js";
export type { EntityMultiPickerProps } from "./forms/entity-multi-picker.js";
export {
  DangerZone,
  DangerZoneAction,
  FieldRow,
  FormActions,
  FormErrorSummary,
  FormSection,
} from "./forms/form-section.js";
export type { FormErrorSummaryProps } from "./forms/form-section.js";
// The public kit and the docs call it ErrorSummary: both names resolve to the same component.
export {
  FormErrorSummary as ErrorSummary,
  type FormErrorSummaryProps as ErrorSummaryProps,
} from "./forms/form-section.js";
export { ChoiceFieldset } from "./forms/choice-fieldset.js";
export type { ChoiceFieldsetProps } from "./forms/choice-fieldset.js";
export { ReviewSection, StepHeader, StepIndicator } from "./forms/wizard.js";
export { ListEditor } from "./forms/list-editor.js";
export { SortableList } from "./forms/sortable-list.js";
export type { SortableListProps } from "./forms/sortable-list.js";
export { RichTextField } from "./forms/rich-text-field.js";
export type { RichTextFieldProps } from "./forms/rich-text-field.js";
export type { RichTextSpan } from "./forms/rich-text-model.js";
export type { WizardStep } from "./forms/wizard.js";

// Data
export { DataTable } from "./data/data-table.js";
export type { DataTableProps } from "./data/data-table.js";
export { sortRows, useSortedRows } from "./data/sort-rows.js";
export { BulkActionBar } from "./data/bulk-action-bar.js";
export { DateRangeFilter } from "./data/date-range-filter.js";
export {
  DEFAULT_DATE_PRESETS,
  daysBefore,
  londonToday,
  shiftDay,
} from "./data/date-ranges.js";
export type { DateRangePreset, DayRange } from "./data/date-ranges.js";
export { ListPageSkeleton, NeutralPageSkeleton } from "./data/list-page-skeleton.js";
export {
  ActiveFilterChips,
  DataTableToolbar,
  DataViews,
  FilterMenu,
  TableSearch,
  useTableDensity,
} from "./data/toolbar.js";
export { searchChipLabel } from "./data/search-chip.js";
export { fitViewTabs } from "@auction/ui/lax/helpers";
export { FilterSheet } from "./data/filter-sheet.js";
export type {
  FilterChecklistSection,
  FilterDateRangeSection,
  FilterEntitySection,
  FilterRadioSection,
  FilterSheetSection,
  FilterSheetValues,
} from "./data/filter-sheet.js";
export { rowActionsColumn } from "./data/row-actions.js";
export { SortMenu } from "./data/sort-menu.js";
export type { SortOption } from "./data/sort-menu.js";
export { STAFF_DEFAULT_PAGE_SIZE, parseStaffPageSize } from "./lib/page-size.js";
export {
  CellLink,
  CellThumbnail,
  EmptyValue,
  PersonCell,
  PrimaryCell,
  StackedCell,
  StaffDate,
  StaffMoney,
  staffCellLinkClass,
} from "./data/cells.js";

export { metricCellFromKpiTile } from "./data/metric-cell-from-kpi.js";
export type { KpiTileLike } from "./data/metric-cell-from-kpi.js";
export { RelatedRecordsSection } from "./data/related-records-section.js";
export type { RelatedRecordsSectionProps } from "./data/related-records-section.js";

// Access
export { ReadOnlyView as StaffReadOnly } from "@auction/ui/lax";
export {
  Permitted,
  StaffAccessProvider,
  useStaffAccess,
  useStaffCan,
} from "./access/staff-access.js";
export type { StaffAccess, StaffPermission } from "./access/staff-access.js";
export { CsvExportMenu } from "./data/csv-export-menu.js";
export type { CsvExportScope } from "./data/csv-export-menu.js";
export { StaffChip } from "./display/staff-chip.js";
export { StaffAvatar } from "./display/staff-avatar.js";
export type { StaffChipProps } from "./display/staff-chip.js";

// Page templates
export { ListPage } from "./templates/list-page.js";
export type { ListPageAccess, ListPageProps, ListPageTable } from "./templates/list-page.js";
export {
  DetailColumns,
  DetailError,
  DetailPage,
  DetailPageSkeleton,
} from "./templates/detail-page.js";
export type { DetailPageProps, DetailPageReference } from "./templates/detail-page.js";
export { FormPage, FormPageSkeleton } from "./templates/form-page.js";
export { SectionsPageSkeleton } from "./templates/sections-page-skeleton.js";
export type { SectionsPageSkeletonSection } from "./templates/sections-page-skeleton.js";
export { NEEDS_WIDER_SCREEN_MIN_PX, NeedsWiderScreen } from "./display/needs-wider-screen.js";
export type { FormPageProps } from "./templates/form-page.js";
export type { ActiveFilter, DataView, FilterOption } from "./data/toolbar.js";
export { SavedViewsError, useSavedViews } from "./data/saved-views.js";
export { savedViewsFailure } from "./data/saved-views-failures.js";
export { sameViewQuery, viewQuery } from "./data/view-query.js";
export {
  LIST_QUERY_PARAM,
  LIST_STATE_PARAMS,
  decodeSort,
  encodeSort,
  listQueryFromRecord,
  listStateHref,
  listStateQuery,
  parseListState,
  recordHrefInList,
  updateListState,
} from "./data/list-state.js";
export type { ListState, ListStateOptions } from "./data/list-state.js";
export type {
  SavedView,
  SavedViewItem,
  SavedViewsControls,
  SavedViewsErrorCode,
  SavedViewsPort,
  SavedViewsResult,
} from "./data/saved-views.js";
export type { TeamView } from "./data/views-menu.js";
export type {
  BulkSelectionScope,
  CellTruncation,
  DataColumn,
  SelectAllMatching,
  SortDirection,
  SortState,
  TableDensity,
} from "./data/types.js";

// Panels
export {
  BesidePanelInset,
  useBesidePanelWidth,
  DetailPanel,
  OPEN_FULL_PAGE_LABEL,
  PanelSection,
} from "./panels/detail-panel.js";
export type { DetailPanelProps, PanelMetaFact } from "./panels/detail-panel.js";
export { useQueuePanel } from "./panels/queue-panel.js";
export type { PanelQueue, QueuePanelOptions, QueuePanelState } from "./panels/queue-panel.js";
export { ConfirmActionDialog, StaffDialog } from "./panels/staff-dialog.js";
export type {
  ConfirmActionDialogProps,
  ConfirmReason,
  StaffDialogProps,
} from "./panels/staff-dialog.js";
export { StaffFormDialog } from "./panels/staff-form-dialog.js";
export type { StaffFormDialogProps } from "./panels/staff-form-dialog.js";
export { StaffToaster } from "./panels/toaster.js";
export { toastUndo } from "./panels/feedback.js";
export { notify } from "@auction/ui/lax/notify";
export {
  STAFF_STEP_UP_FAILED,
  StepUpDialog,
  StepUpNotice,
  isStaffStepUpRequired,
  useStaffStepUp,
} from "./panels/step-up.js";
/** Toasts for the StaffToaster: `toast.success("Refund requested")`. */
export { toast } from "sonner";

// Shell
export { StaffShell } from "./shell/staff-shell.js";
export { STAFF_NAV_COOKIE } from "./shell/nav-cookie.js";
export type { StaffShellProps } from "./shell/staff-shell.js";
export { AccountMenu } from "./shell/account-menu.js";
export { initialsOf } from "./lib/initials.js";
export { buildStaffProducts } from "./shell/staff-products.js";
export { CommandPalette } from "./shell/command-palette.js";
export { StaffBreadcrumbs } from "./shell/breadcrumbs.js";
export { BreadcrumbRow } from "./shell/breadcrumb-row.js";
export { RecordPager, recordPosition } from "./shell/record-pager.js";
export { ListRecordPager } from "./shell/list-record-pager.js";
export { listRecordPager, loadListRecordPager } from "./data/list-record.js";
export type { ListRecordPagerModel } from "./data/list-record.js";
export type { RecordPosition } from "./shell/record-pager.js";
export { useStaffShortcuts } from "./shell/shortcuts.js";
export { MetaItem, PageHeader, STAFF_PAGE_TITLE_CLASS } from "./shell/page-header.js";
export type { PageHeaderProps } from "./shell/page-header.js";
export { OverflowMenu } from "./shell/overflow-menu.js";
export {
  STAFF_THEME_COOKIE,
  applyStaffTheme,
  parseStaffTheme,
  staffThemeHtmlAttributes,
} from "./shell/theme.js";
export type { OverflowAction } from "./shell/overflow-menu.js";
export { resolveActiveItem } from "./shell/sidebar-nav.js";
export { navCountText } from "./shell/nav-count.js";
export { PlainLink } from "@auction/ui/lax";
export type {
  LinkComponent as StaffLinkComponent,
  LinkProps as StaffLinkProps,
} from "@auction/ui/lax";
export type {
  StaffBreadcrumb,
  StaffCommand,
  StaffCommandSearch,
  StaffNavCountTone,
  StaffNavGroup,
  StaffNavItem,
  StaffProduct,
  StaffTheme,
  StaffUser,
} from "./shell/types.js";
