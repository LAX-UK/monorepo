import { formatDate } from "@/lib/format-date";
import { formatMinorUnits } from "@/lib/format-money";
import type { WorkDetailVm } from "@/server/domain/portfolio-work-detail.vm";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@auction/ui/components/table";
import { ButtonLink, EmptyState } from "@auction/ui/lax";
import { InlineTextLink } from "@auction/ui/lax/inline-text-link";
import { StatusBadge } from "@auction/ui/lax/status-badge";
import { CARD, CARD_PADDING, CARD_TITLE } from "./account-ui";
import { CurrencyAmounts } from "./portfolio-parts";
import { ProductText } from "./product-name";
import { WorkThumbnail } from "./work-thumbnail.client";

function Section({
  id,
  heading,
  children,
}: {
  id: string;
  heading: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-labelledby={`${id}-heading`}
      className={`flex flex-col gap-4 ${CARD} ${CARD_PADDING}`}
    >
      <h2 id={`${id}-heading`} className={CARD_TITLE}>
        {heading}
      </h2>
      {children}
    </section>
  );
}

function AcquisitionRecord({ work }: { work: WorkDetailVm }) {
  const amountHeading = work.costsAreDue
    ? "Amount due"
    : work.paymentConfirming
      ? "Amount being confirmed"
      : "Amount paid";
  return (
    <Section id="acquisition" heading="Acquisition record">
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
        <dt className="text-on-surface-variant">Acquired</dt>
        <dd>{formatDate(work.acquiredAt)}</dd>
        <dt className="text-on-surface-variant">Product</dt>
        <dd>
          <ProductText text={work.productLabel} />
        </dd>
        <dt className="text-on-surface-variant">Seller business</dt>
        <dd>{work.businessName}</dd>
      </dl>
      {work.costLines.length === 0 ? (
        <EmptyState
          size="compact"
          headingLevel="h3"
          illustration="ledger"
          title="No cost lines have been recorded for this work yet"
        />
      ) : (
        <Table>
          <TableCaption className="sr-only">
            What this work cost, line by line, each in the currency it was charged in.
          </TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">Cost</TableHead>
              <TableHead scope="col" className="text-right">
                {amountHeading}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {work.costLines.map((line) => (
              <TableRow key={line.key}>
                <TableCell>{line.label}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {line.deduction ? "\u2212" : ""}
                  {formatMinorUnits(line.amount, line.currency)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell>Total</TableCell>
              <TableCell className="text-right">
                <CurrencyAmounts totals={work.total} />
              </TableCell>
            </TableRow>
          </TableFooter>
        </Table>
      )}
    </Section>
  );
}

function Documents({ work }: { work: WorkDetailVm }) {
  return (
    <Section id="documents" heading="Documents">
      {work.documents.length === 0 ? (
        <EmptyState
          size="compact"
          headingLevel="h3"
          illustration="ledger"
          title="No documents are listed for this work yet"
        />
      ) : (
        <ul className="flex flex-col divide-y divide-border-hairline">
          {work.documents.map((doc) => (
            <li
              key={doc.key}
              className="flex min-h-11 flex-wrap items-center justify-between gap-2 py-2"
            >
              {doc.href ? (
                <InlineTextLink
                  href={doc.href}
                  className="inline-flex min-h-11 items-center text-sm font-medium"
                >
                  {doc.label}
                </InlineTextLink>
              ) : (
                <span className="text-sm font-medium">{doc.label}</span>
              )}
              {doc.note ? (
                <span className="text-xs text-on-surface-variant">Expected. {doc.note}</span>
              ) : (
                <span className="text-xs text-on-surface-variant">Available</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Actions({ work }: { work: WorkDetailVm }) {
  if (work.actions.length === 0) return null;
  return (
    <Section id="actions" heading="What you can do">
      <ul className="flex flex-wrap gap-3">
        {work.actions.map((action) => (
          <li key={action.key}>
            <ButtonLink href={action.href} variant="secondary">
              {action.label}
            </ButtonLink>
          </li>
        ))}
      </ul>
      <p className="text-xs text-on-surface-variant">
        These open <ProductText text={work.productLabel} />.
      </p>
    </Section>
  );
}

/** One work's acquisition record, documents and next steps, all read from the product that sold it. */
export function PortfolioWorkDetail({ work }: { work: WorkDetailVm }) {
  return (
    <>
      <header className="flex items-start gap-4 sm:gap-6">
        <WorkThumbnail
          src={work.image}
          blurDataURL={work.imageBlur}
          plate={work.imagePlate}
          className="size-20 shrink-0 sm:size-28"
        />
        <div className="flex min-w-0 flex-col gap-2">
          <h1 className="font-headline text-lax-32 font-semibold tracking-tight break-words sm:text-lax-40">
            {work.title}
          </h1>
          {work.artist ? <p className="text-sm text-on-surface-variant">{work.artist}</p> : null}
          {work.edition ? <p className="text-sm text-on-surface-variant">{work.edition}</p> : null}
          <StatusBadge tone={work.statusStyle.tone} shape={work.statusStyle.cue}>
            {work.statusLabel}
          </StatusBadge>
        </div>
      </header>
      <AcquisitionRecord work={work} />
      <Documents work={work} />
      <Actions work={work} />
      <Section id="value" heading="Value">
        <p className="text-sm text-on-surface-variant">{work.valueNote}</p>
      </Section>
    </>
  );
}
