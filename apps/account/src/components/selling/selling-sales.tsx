import { AccountSection, CARD, EMPTY_STATE } from "@/components/account-ui";
import { PORTFOLIO_ROUTES } from "@/server/domain/portfolio-routes";
import { SELLING_ROUTES, salesStatementCsvHref } from "@/server/domain/selling/selling-routes";
import {
  SALES_PERIODS,
  SALES_PERIOD_LABELS,
  type SaleRowVm,
  type SalesPageVm,
  type SalesPeriod,
} from "@/server/domain/selling/selling-sales.vm";
import { cn } from "@auction/ui";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@auction/ui/components/table";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { EmptyState } from "@auction/ui/lax/empty-state";
import { InlineTextLink } from "@auction/ui/lax/inline-text-link";
import { TextLink } from "@auction/ui/lax/text-link";
import {
  CELL,
  EDGE,
  MONEY,
  ROW,
  SellingStat,
  SellingStats,
  SellingStatus,
  formatPence,
} from "./selling-parts";

/**
 * The statement's period as a row of links (two by two on a phone), so the choice is visible and
 * works without JavaScript; the current one is marked with `aria-current` and a filled segment.
 */
function PeriodSelector({ current }: { current: SalesPeriod }) {
  return (
    <nav aria-label="Period">
      <ul className="grid grid-cols-2 gap-1 rounded-lg border border-control-border bg-surface p-1 sm:inline-flex">
        {SALES_PERIODS.map((period) => {
          const selected = period === current;
          return (
            <li key={period}>
              <a
                href={
                  period === "all"
                    ? SELLING_ROUTES.sales
                    : `${SELLING_ROUTES.sales}?period=${period}`
                }
                aria-current={selected ? "page" : undefined}
                className={cn(
                  "flex min-h-9 items-center justify-center rounded-md px-3 text-sm whitespace-nowrap transition-colors",
                  selected
                    ? "bg-surface-container font-semibold text-on-surface"
                    : "font-medium text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface",
                )}
              >
                {SALES_PERIOD_LABELS[period]}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function SalesTable({ rows }: { rows: SaleRowVm[] }) {
  return (
    <div className={cn(CARD, "hidden overflow-hidden md:block")}>
      <Table>
        <TableCaption className="sr-only">
          Each edition you sold, newest first, with what lax pays you for it.
        </TableCaption>
        <TableHeader>
          <TableRow className={ROW}>
            <TableHead scope="col" className={cn(EDGE, "h-11")}>
              Artwork
            </TableHead>
            <TableHead scope="col" className={cn(EDGE, "h-11")}>
              Sold
            </TableHead>
            <TableHead scope="col" className={cn(EDGE, "h-11 text-right")}>
              Sale price
            </TableHead>
            <TableHead scope="col" className={cn(EDGE, "h-11 text-right")}>
              lax fees
            </TableHead>
            <TableHead scope="col" className={cn(EDGE, "h-11 text-right")}>
              Refunded
            </TableHead>
            <TableHead scope="col" className={cn(EDGE, "h-11 text-right")}>
              Net to you
            </TableHead>
            <TableHead scope="col" className={cn(EDGE, "h-11")}>
              Payout
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.saleId} className={ROW}>
              <TableCell className={CELL}>
                <span className="block font-medium text-on-surface">{row.title}</span>
                {row.edition ? (
                  <span className="block text-xs text-on-surface-variant">{row.edition}</span>
                ) : null}
              </TableCell>
              <TableCell className={CELL}>
                <span className="block whitespace-nowrap">{row.soldOn}</span>
                <span className="block text-xs text-on-surface-variant">{row.channel}</span>
              </TableCell>
              <TableCell className={cn(CELL, MONEY)}>{formatPence(row.salePricePence)}</TableCell>
              <TableCell className={cn(CELL, MONEY)}>{formatPence(row.feesPence)}</TableCell>
              <TableCell className={cn(CELL, MONEY)}>
                {row.refundedPence > 0 ? formatPence(row.refundedPence) : "—"}
              </TableCell>
              <TableCell className={cn(CELL, MONEY, "font-semibold text-on-surface")}>
                {formatPence(row.netPence)}
              </TableCell>
              <TableCell className={CELL}>
                <SellingStatus
                  label={row.payout.label}
                  tone={row.payout.tone}
                  {...(row.payout.shape ? { shape: row.payout.shape } : {})}
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function SalesList({ rows }: { rows: SaleRowVm[] }) {
  return (
    <ul
      aria-label="Sales"
      className={cn(CARD, "flex flex-col divide-y divide-border-hairline px-4 md:hidden")}
    >
      {rows.map((row) => (
        <li key={row.saleId} className="flex flex-col gap-2 py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-medium break-words text-on-surface">{row.title}</p>
              <p className="text-xs text-on-surface-variant">
                {[row.edition, row.soldOn, row.channel].filter(Boolean).join(" · ")}
              </p>
            </div>
            <p className="font-headline text-base font-semibold tabular-nums whitespace-nowrap">
              {formatPence(row.netPence)}
            </p>
          </div>
          <dl className="grid grid-cols-2 gap-x-4 text-xs text-on-surface-variant">
            <dt>Sale price</dt>
            <dd className={MONEY}>{formatPence(row.salePricePence)}</dd>
            <dt>lax fees</dt>
            <dd className={MONEY}>{formatPence(row.feesPence)}</dd>
            {row.refundedPence > 0 ? (
              <>
                <dt>Refunded</dt>
                <dd className={MONEY}>{formatPence(row.refundedPence)}</dd>
              </>
            ) : null}
          </dl>
          <SellingStatus
            label={row.payout.label}
            tone={row.payout.tone}
            {...(row.payout.shape ? { shape: row.payout.shape } : {})}
            className="self-start"
          />
        </li>
      ))}
    </ul>
  );
}

/** The sales statement: totals for the chosen period, then each sale with its payout. */
export function SellingSales({ page }: { page: SalesPageVm }) {
  if (page.totalCount === 0) {
    return (
      <EmptyState
        illustration="ledger"
        className={EMPTY_STATE}
        headingLevel="h2"
        title="No sales yet"
        description="When an edition you sell is bought, it appears here with the lax fees and what you are paid."
        actions={<TextLink href={SELLING_ROUTES.payouts}>Check your payout setup</TextLink>}
      />
    );
  }
  const { summary } = page;
  const csvHref = salesStatementCsvHref(page.period);
  return (
    <>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <PeriodSelector current={page.period} />
        {page.rows.length > 0 ? (
          // No `download` attribute: a failed export redirects to a page, which a download link
          // would save as a file instead of showing. The route's Content-Disposition still saves a
          // good CSV under its own name.
          <ButtonLink href={csvHref} variant="secondary" className="self-start sm:self-auto">
            Download CSV
          </ButtonLink>
        ) : null}
      </div>

      {page.noneInPeriod ? (
        <EmptyState
          illustration="search"
          className={EMPTY_STATE}
          headingLevel="h2"
          title="No sales in this period"
          description="Choose another period to see its sales."
          actions={<TextLink href={SELLING_ROUTES.sales}>Show all sales</TextLink>}
        />
      ) : (
        <>
          <SellingStats
            label={`Totals for ${SALES_PERIOD_LABELS[page.period].toLowerCase()}${page.periodRange ? `, ${page.periodRange}` : ""}`}
          >
            <SellingStat
              label="Sales"
              value={String(summary.count)}
              {...(page.periodRange ? { hint: page.periodRange } : {})}
            />
            <SellingStat label="Sale price" value={formatPence(summary.salePricePence)} />
            <SellingStat label="lax fees" value={formatPence(summary.feesPence)} />
            {summary.refundedPence > 0 ? (
              <SellingStat label="Refunded" value={formatPence(summary.refundedPence)} />
            ) : null}
            <SellingStat
              label="Net to you"
              value={formatPence(summary.netPence)}
              hint={`${formatPence(summary.paidOutPence)} paid · ${formatPence(summary.toComePence)} to come`}
            />
          </SellingStats>
          <AccountSection id="sales" title="Sold editions">
            <SalesTable rows={page.rows} />
            <SalesList rows={page.rows} />
          </AccountSection>
        </>
      )}
      <p className="text-sm text-on-surface-variant">
        Every payment across lax, including what you pay, is in{" "}
        <InlineTextLink href={PORTFOLIO_ROUTES.money} className="hover:text-on-surface">
          Money
        </InlineTextLink>
        .
      </p>
    </>
  );
}
