import type { HomePagePreviewResult } from "@/components/admin/home-page/get-home-page-preview.server";
import { PreviewRefreshButton } from "@/components/admin/home-page/home-page-preview-actions";
import {
  HOME_STATE_LABEL,
  type HomePagePreview,
  type MissingFeatured,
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
import { Fragment } from "react";

const LIST_GRID = "grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2";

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
          <Fragment key={block.id}>
            <Block block={block} canEdit={canEdit} />
            {block.id === "cover" && preview.noLotSections ? (
              <p className="text-staff-sm text-staff-muted">{NO_LOT_SECTIONS_LINE}</p>
            ) : null}
          </Fragment>
        ))}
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
      {block.saleRows.length > 0 ? (
        <ul className={LIST_GRID}>
          {block.saleRows.map((row) => (
            <li key={row.saleId} className="flex min-w-0 flex-col gap-1.5">
              <span className="flex flex-wrap items-baseline gap-x-2">
                {row.slide ? (
                  <span className="text-staff-xs text-staff-muted">Slide {row.slide}</span>
                ) : null}
                <span className="text-staff-sm font-medium text-staff-fg">{row.title}</span>
                <span className="text-staff-xs text-staff-muted">{row.line}</span>
              </span>
              {row.picture ? (
                <span className="text-staff-xs text-staff-muted">{row.picture}</span>
              ) : null}
              {row.lot ? <LotRow lot={row.lot} /> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {block.lots.length > 0 ? (
        <ul className={LIST_GRID}>
          {block.lots.map((lot) => (
            <li key={lot.lotId} className="min-w-0">
              <LotRow lot={lot} />
            </li>
          ))}
        </ul>
      ) : null}
      {block.id === "bidNow" || block.id === "highlights" ? (
        <TurnsLine sales={block.sales} />
      ) : null}
      {!hasBody && block.shown && !block.summary && !block.note ? (
        <p className="text-staff-sm text-staff-muted">Shown</p>
      ) : null}
      <SaleNotes block={block} />
      {block.sales.length > 0 ? <SaleLinks sales={block.sales} canEdit={canEdit} /> : null}
    </div>
  );
}

/**
 * What the page leaves out, and what staff should know about each sale: the featured lots that did
 * not appear, then the sale's warnings, as muted lines. Under a block with several sales the lines
 * sit under each sale's title.
 */
function SaleNotes({ block }: { block: PreviewBlock }) {
  const groups = new Map<
    string,
    { title: string; missing: MissingFeatured[]; warnings: string[] }
  >();
  const group = (saleId: string, title: string) => {
    let entry = groups.get(saleId);
    if (!entry) {
      entry = { title, missing: [], warnings: [] };
      groups.set(saleId, entry);
    }
    return entry;
  };
  for (const sale of block.sales) group(sale.saleId, sale.title);
  for (const missing of block.missing)
    group(missing.saleId, missing.saleTitle).missing.push(missing);
  for (const warning of block.warnings) {
    group(warning.saleId, warning.title).warnings.push(...warning.lines);
  }
  const noted = [...groups.entries()].filter(
    ([, entry]) => entry.missing.length > 0 || entry.warnings.length > 0,
  );
  if (noted.length === 0) return null;
  const titled = block.sales.length > 1;
  return (
    <div className="flex flex-col gap-2">
      {noted.map(([saleId, entry]) => (
        <div key={saleId} className="flex flex-col gap-0.5 text-staff-xs text-staff-muted">
          {titled && !namesSale(entry) ? (
            <span className="font-medium text-staff-fg">{entry.title}</span>
          ) : null}
          <ul className="flex flex-col gap-0.5">
            {entry.missing.map((missing) => (
              <li key={`${missing.lotId}-${missing.reason.kind}`}>{missingLine(missing)}</li>
            ))}
            {entry.warnings.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** True when the group's only line is a "not reached" line that already starts with the sale name. */
function namesSale(entry: {
  title: string;
  missing: MissingFeatured[];
  warnings: string[];
}): boolean {
  const [only] = entry.missing;
  return (
    entry.missing.length === 1 &&
    entry.warnings.length === 0 &&
    only !== undefined &&
    only.reason.kind === "saleNotReached" &&
    missingLine(only).startsWith(entry.title)
  );
}

function TurnsLine({ sales }: { sales: readonly PreviewSale[] }) {
  const inTurn = sales.filter((sale) => !sale.behind);
  if (inTurn.length === 0) return null;
  const turns = inTurn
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
