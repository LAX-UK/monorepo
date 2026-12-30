import {
  CARD,
  CARD_PADDING,
  CARD_TITLE,
  EMPTY_STATE,
  FIGURE_MEDIUM,
  FIGURE_TABLE,
  SECTION_TITLE,
} from "@/components/account-ui";
import type { FilterFieldVm } from "@/lib/filter-query";
import { formatDate } from "@/lib/format-date";
import { formatMinorUnits } from "@/lib/format-money";
import {
  MONEY_SECTION_LABELS,
  MONEY_STATUS_LABELS,
  PRODUCT_LABELS,
  moneyStatusStyle,
} from "@/server/domain/portfolio-labels";
import {
  LEDGER_ANCHOR,
  type MoneyPageVm,
  type MoneySummaryCardVm,
} from "@/server/domain/portfolio-money-page.vm";
import { safeDeepLink } from "@/server/domain/safe-deep-link";
import { LAX_PRODUCT_NAMES } from "@auction/branding/product-names";
import {
  LAX_BUSINESS_KEYS,
  type LaxBusinessKey,
  type LaxMoneyEntryV1,
  type LaxProductId,
  type MoneyFilter,
  type MoneySectionKey,
  moneyProductOf,
  moneySectionOf,
} from "@auction/lax-ecosystem";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@auction/ui/components/table";
import { EmptyState } from "@auction/ui/lax/empty-state";
import { InlineTextLink } from "@auction/ui/lax/inline-text-link";
import { StatusBadge } from "@auction/ui/lax/status-badge";
import { Fragment } from "react";
import { FilterToolbar } from "./filter-toolbar.client";
import { type ProductHrefs, ProductLink, ProductName } from "./product-name";

const BUSINESS_NAMES: Record<LaxBusinessKey, string> = {
  lax_bid: LAX_PRODUCT_NAMES.bid,
  lax_art: LAX_PRODUCT_NAMES.art,
};

export const MONEY_SEPARATION_NOTE =
  "Totals are kept separate for each business and currency. They are what you paid or owe, not what your works are worth.";

function EntryLink({ entry }: { entry: LaxMoneyEntryV1 }) {
  const href = safeDeepLink(entry.href);
  if (!href) return <span className="text-on-surface-variant">No link</span>;
  return (
    <InlineTextLink href={href} className="inline-flex min-h-11 items-center whitespace-nowrap">
      Open in {PRODUCT_LABELS[moneyProductOf(entry)]}
    </InlineTextLink>
  );
}

/** The rest of a part-paid bank transfer says so beside its amount, so it is not read as a fresh bill. */
function StillToSendNote({ entry }: { entry: LaxMoneyEntryV1 }) {
  if (!entry.stillToSend) return null;
  return (
    <span className="block text-xs text-on-surface-variant">
      {formatMinorUnits(entry.amount, entry.currency)} still to send on your bank transfer
    </span>
  );
}

function EntryProduct({ entry }: { entry: LaxMoneyEntryV1 }) {
  const product = moneyProductOf(entry);
  return <ProductName product={product}>{PRODUCT_LABELS[product]}</ProductName>;
}

/**
 * The products joined with a dot: "lax shop · lax art". Each name goes to its product when this
 * environment has a home page for it (docs/design/product-names.md); otherwise it is plain text.
 */
function ProductList({
  products,
  hrefs,
}: {
  products: readonly LaxProductId[];
  hrefs: ProductHrefs;
}) {
  return (
    <>
      {products.map((product, index) => (
        <Fragment key={product}>
          {index > 0 ? " · " : null}
          {hrefs[product] ? (
            <ProductLink product={product} href={hrefs[product]} />
          ) : (
            <ProductName product={product}>{PRODUCT_LABELS[product]}</ProductName>
          )}
        </Fragment>
      ))}
    </>
  );
}

function EntryStatus({ entry }: { entry: LaxMoneyEntryV1 }) {
  const { tone, cue } = moneyStatusStyle(entry.status, moneySectionOf(entry));
  return (
    <StatusBadge tone={tone} shape={cue}>
      {MONEY_STATUS_LABELS[entry.status]}
    </StatusBadge>
  );
}

function SummaryCards({ cards, hrefs }: { cards: MoneySummaryCardVm[]; hrefs: ProductHrefs }) {
  return (
    <section aria-label="Totals by business" className="grid gap-4 md:grid-cols-2">
      {cards.map((card) => (
        <article
          key={card.key}
          aria-labelledby={`money-${card.key}-heading`}
          className={`flex flex-col gap-4 ${CARD} ${CARD_PADDING}`}
        >
          <div className="flex flex-col gap-1">
            <h2 id={`money-${card.key}-heading`} className={CARD_TITLE}>
              {card.legalName}
            </h2>
            <p className="text-sm text-on-surface-variant">
              <ProductList products={card.products} hrefs={hrefs} />
            </p>
          </div>
          <dl className="flex flex-col divide-y divide-border-hairline">
            {card.lines.map((line) => (
              <div
                key={line.section}
                className="flex items-baseline justify-between gap-4 py-2 first:pt-0"
              >
                <dt className="text-sm text-on-surface-variant">{line.label}</dt>
                <dd className={`flex flex-col items-end ${FIGURE_MEDIUM}`}>
                  {line.totals.length > 0 ? (
                    line.totals.map((total) => (
                      <span key={total.currency}>
                        {formatMinorUnits(total.amount, total.currency)}
                      </span>
                    ))
                  ) : (
                    <span className="text-sm font-normal text-on-surface-variant">
                      Nothing counted
                    </span>
                  )}
                </dd>
              </div>
            ))}
          </dl>
          <a
            href={card.ledgerHref}
            className="inline-flex min-h-11 items-center text-sm font-medium underline"
          >
            See {card.legalName} payments in the ledger
          </a>
        </article>
      ))}
    </section>
  );
}

function Ledger({ ledger }: { ledger: LaxMoneyEntryV1[] }) {
  return (
    <section
      id={LEDGER_ANCHOR}
      aria-labelledby="money-ledger-heading"
      className="flex scroll-mt-4 flex-col gap-4"
    >
      <h2 id="money-ledger-heading" className={SECTION_TITLE}>
        Ledger
      </h2>
      <div className="hidden md:block">
        <Table>
          <TableCaption className="sr-only">
            Every money entry from all your lax products, newest first.
          </TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">Date</TableHead>
              <TableHead scope="col">Product</TableHead>
              <TableHead scope="col">Type</TableHead>
              <TableHead scope="col">Status</TableHead>
              <TableHead scope="col" className="text-right">
                Amount
              </TableHead>
              <TableHead scope="col">
                <span className="sr-only">Link</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {ledger.map((entry) => (
              <TableRow key={`${entry.business.key}:${entry.id}`}>
                <TableCell className="whitespace-nowrap">{formatDate(entry.occurredAt)}</TableCell>
                <TableCell>
                  <EntryProduct entry={entry} />
                  <span className="block text-xs text-on-surface-variant">
                    {entry.business.legalName}
                  </span>
                </TableCell>
                <TableCell>
                  {MONEY_SECTION_LABELS[moneySectionOf(entry)]}
                  <StillToSendNote entry={entry} />
                </TableCell>
                <TableCell>
                  <EntryStatus entry={entry} />
                </TableCell>
                <TableCell className={`text-right ${FIGURE_TABLE}`}>
                  {formatMinorUnits(entry.amount, entry.currency)}
                </TableCell>
                <TableCell className="text-right">
                  <EntryLink entry={entry} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <ul className="flex flex-col divide-y divide-border-hairline md:hidden" aria-label="Ledger">
        {ledger.map((entry) => (
          <li key={`${entry.business.key}:${entry.id}`} className="flex flex-col gap-0.5 py-3">
            <div className="flex items-center justify-between gap-3">
              <p className={FIGURE_TABLE}>{formatMinorUnits(entry.amount, entry.currency)}</p>
              <EntryStatus entry={entry} />
            </div>
            <p className="text-sm">
              <EntryProduct entry={entry} /> · {MONEY_SECTION_LABELS[moneySectionOf(entry)]}
            </p>
            <StillToSendNote entry={entry} />
            <p className="text-xs text-on-surface-variant">{entry.business.legalName}</p>
            <p className="text-xs text-on-surface-variant">
              {formatDate(entry.occurredAt)} · <EntryLink entry={entry} />
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function toFields(
  filter: MoneyFilter,
  currencies: string[],
  sections: MoneySectionKey[],
): FilterFieldVm[] {
  return [
    {
      name: "business",
      label: "Business",
      value: filter.business ?? "",
      options: LAX_BUSINESS_KEYS.map((value) => ({ value, label: BUSINESS_NAMES[value] })),
    },
    {
      name: "section",
      label: "Type",
      value: filter.section ?? "",
      options: sections.map((value) => ({
        value,
        label: MONEY_SECTION_LABELS[value],
      })),
    },
    {
      name: "currency",
      label: "Currency",
      value: filter.currency ?? "",
      options: currencies.map((value) => ({ value, label: value })),
    },
  ];
}

/**
 * Totals per business, then the ledger that lists every payment line once. Filters narrow both.
 * Nothing here adds categories together or converts a currency.
 */
export function PortfolioMoney({
  page,
  filter,
  action,
  totalCount,
  productHrefs,
}: {
  page: MoneyPageVm;
  filter: MoneyFilter;
  action: string;
  /** How many entries exist before any filter, so the count can say "3 of 12". */
  totalCount: number;
  /** Where each offered product lives, so the product line on a business card can link. */
  productHrefs: ProductHrefs;
}) {
  const { money } = page;
  return (
    <>
      <p className="text-sm text-on-surface-variant">{MONEY_SEPARATION_NOTE}</p>
      <FilterToolbar
        action={action}
        noun="entries"
        fields={toFields(filter, page.currencies, page.sections)}
        shown={money.ledger.length}
        total={totalCount}
      />
      {money.noResults ? (
        <EmptyState
          illustration="search"
          className={EMPTY_STATE}
          headingLevel="h2"
          title="No money entries match these filters"
          description="Try a different filter, or clear them to see everything."
          actions={
            <a href={action} className="inline-flex min-h-11 items-center underline">
              Clear all filters
            </a>
          }
        />
      ) : (
        <>
          <SummaryCards cards={page.summary} hrefs={productHrefs} />
          <Ledger ledger={money.ledger} />
        </>
      )}
    </>
  );
}
