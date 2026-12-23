import type { HomePagePreviewResult } from "@/components/admin/home-page/get-home-page-preview.server";
import { PreviewRefreshButton } from "@/components/admin/home-page/home-page-preview-actions";
import {
  HOME_STATE_LABEL,
  type HomePagePreview,
  NO_LOT_SECTIONS_LINE,
  type PreviewBlock,
  type PreviewLot,
  type PreviewSale,
  SALES_NOT_READ_LINE,
  lotLine,
  missingLine,
  originLabel,
} from "@/lib/admin/home-page/home-page-preview";
import { resolveMediaSrc } from "@/lib/media/resolve-media-src";
import {
  Notice,
  Section,
  StaffButtonLink,
  StaffDate,
  StaffPicture,
  StaffTooltip,
} from "@auction/staff-ui";

const TITLE = "What the home page shows now";
const DESCRIPTION =
  "Built from the same data as the public page. Featured lots and pins are set on each sale's Cover tab.";
const FRESHNESS_HINT =
  "The home page reuses what it read for up to a minute, so a change can take that long to show.";

/** Where a sale's featured lots are edited: the Cover tab's featured lots section. */
export function featuredLotsHref(saleId: string): string {
  return `/admin/sales/${encodeURIComponent(saleId)}/cover#featured-lots`;
}

/**
 * The home page as staff would see it, section by section, with where each lot came from. It
 * reads a preview built from the public page's own composition, and changes nothing: it has no
 * inputs, only Refresh.
 */
export function HomePagePreviewSection({
  result,
  canEdit,
}: {
  result: HomePagePreviewResult;
  canEdit: boolean;
}) {
  if (!result.ok) {
    return (
      <Section title={TITLE} description={DESCRIPTION}>
        <Notice
          tone="warning"
          alert
          title="The preview could not be built. The home page itself is not affected."
          actions={<PreviewRefreshButton label="Try again" />}
        />
      </Section>
    );
  }
  const { preview } = result;
  return (
    <Section title={TITLE} description={DESCRIPTION} action={<PreviewRefreshButton />}>
      <div className="flex flex-col gap-5">
        <HeaderLine preview={preview} />
        {preview.salesReadFailed ? <Notice tone="warning" title={SALES_NOT_READ_LINE} /> : null}
        {preview.blocks.map((block) => (
          <Block key={block.id} block={block} canEdit={canEdit} />
        ))}
        {preview.noLotSections ? (
          <p className="text-staff-sm text-staff-muted">{NO_LOT_SECTIONS_LINE}</p>
        ) : null}
      </div>
    </Section>
  );
}

function HeaderLine({ preview }: { preview: HomePagePreview }) {
  return (
    <p className="flex flex-wrap items-baseline gap-x-1 text-staff-sm text-staff-muted">
      <span>Built at</span>
      <StaffDate value={preview.builtAt} withTime />
      <span aria-hidden="true">·</span>
      <StaffTooltip label={FRESHNESS_HINT} multiline>
        {/* biome-ignore lint/a11y/noNoninteractiveTabindex: focusable so keyboard users reach the explanation */}
        <span tabIndex={0} aria-describedby="home-preview-freshness">
          Home page state: {HOME_STATE_LABEL[preview.state]}
        </span>
      </StaffTooltip>
      <span id="home-preview-freshness" className="sr-only">
        {FRESHNESS_HINT}
      </span>
    </p>
  );
}

function Block({ block, canEdit }: { block: PreviewBlock; canEdit: boolean }) {
  const hasBody = block.lots.length > 0 || block.saleRows.length > 0;
  return (
    <div
      className="flex flex-col gap-2 border-t border-staff-line-subtle pt-4 first:border-t-0 first:pt-0"
      data-preview-block={block.id}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="text-staff-sm font-semibold text-staff-fg">{block.heading}</h3>
        {block.summary ? (
          <span className="text-staff-sm text-staff-muted">{block.summary}</span>
        ) : null}
      </div>
      {block.note ? <p className="text-staff-sm text-staff-muted">{block.note}</p> : null}
      {block.sales.length > 0 && block.id === "bidNow" ? <TurnsLine sales={block.sales} /> : null}
      {block.sales.length > 0 && block.id === "highlights" ? (
        <TurnsLine sales={block.sales} />
      ) : null}
      {block.saleRows.length > 0 ? (
        <ul className="grid gap-x-6 gap-y-3 sm:grid-cols-[repeat(auto-fill,minmax(280px,1fr))]">
          {block.saleRows.map((row) => (
            <li key={row.saleId} className="flex min-w-0 flex-col gap-1.5">
              <span className="text-staff-sm font-medium text-staff-fg">{row.title}</span>
              <span className="text-staff-xs text-staff-muted">{row.line}</span>
              {row.picture ? (
                <span className="text-staff-xs text-staff-muted">{row.picture}</span>
              ) : null}
              {row.lot ? <LotRow lot={row.lot} /> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {block.lots.length > 0 ? (
        <ul className="grid gap-x-6 gap-y-3 sm:grid-cols-[repeat(auto-fill,minmax(280px,1fr))]">
          {block.lots.map((lot) => (
            <li key={lot.lotId} className="min-w-0">
              <LotRow lot={lot} />
            </li>
          ))}
        </ul>
      ) : null}
      {!hasBody && block.shown && !block.summary && !block.note ? (
        <p className="text-staff-sm text-staff-muted">Shown</p>
      ) : null}
      {block.missing.length > 0 ? (
        <ul className="flex flex-col gap-1 text-staff-xs text-staff-muted">
          {block.missing.map((missing) => (
            <li key={`${missing.saleId}-${missing.lotId}-${missing.reason.kind}`}>
              {missingLine(
                missing,
                block.sales.find((s) => s.saleId === missing.saleId)?.title ?? "",
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {block.warnings.map((warning) => (
        <Notice key={warning.saleId} tone="info" quiet title={warning.title}>
          <ul className="flex flex-col gap-0.5">
            {warning.lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </Notice>
      ))}
      {block.sales.length > 0 ? <SaleLinks sales={block.sales} canEdit={canEdit} /> : null}
    </div>
  );
}

function TurnsLine({ sales }: { sales: readonly PreviewSale[] }) {
  const turns = sales
    .map((sale) => (sale.pinned ? `${sale.title} (pinned ${sale.pinned})` : sale.title))
    .join(", ");
  return <p className="text-staff-xs text-staff-muted">Turns: {turns}</p>;
}

function SaleLinks({ sales, canEdit }: { sales: readonly PreviewSale[]; canEdit: boolean }) {
  const verb = canEdit ? "Edit" : "View";
  // With several sales in a block the sale's name follows the link text, so each link says whose.
  const named = sales.length > 1;
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1">
      {sales.map((sale) => (
        <li key={sale.saleId}>
          <StaffButtonLink
            variant="link"
            size="sm"
            href={featuredLotsHref(sale.saleId)}
            className="max-sm:min-h-11"
          >
            {verb} featured lots
            {named ? <span className="font-normal text-staff-muted"> · {sale.title}</span> : null}
          </StaffButtonLink>
        </li>
      ))}
    </ul>
  );
}

/** A kit list row: a 40px picture, "Lot 12 · Title", and where it came from. */
function LotRow({ lot }: { lot: PreviewLot }) {
  return (
    <div className="flex min-w-0 items-start gap-3">
      <StaffPicture
        src={lot.image ? resolveMediaSrc(lot.image) : null}
        alt=""
        decorative
        className="size-10 shrink-0 rounded-staff-xs bg-staff-sunken"
      />
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-staff-sm font-medium text-staff-fg">{lotLine(lot)}</span>
        <span className="text-staff-xs text-staff-muted">
          {originLabel(lot.saleTitle, lot.origin)}
        </span>
      </span>
    </div>
  );
}
