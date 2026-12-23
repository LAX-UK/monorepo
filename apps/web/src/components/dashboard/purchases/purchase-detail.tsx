import { WorkspacePanel } from "@/components/dashboard/primitives/workspace-panel";
import { MediaImage } from "@/components/ui/media-image";
import { COLLECT_COPY } from "@/lib/collect/collect-copy";
import { dashboardCheckoutLotUrl } from "@/lib/dashboard/dashboard-copy";
import type { DeliveryPanelVm } from "@/lib/purchases/purchase-delivery.vm";
import type { PurchaseHandoverVm } from "@/lib/purchases/purchase-handover";
import type {
  PurchaseInvoiceCardVm,
  ReplacedInvoiceVm,
} from "@/lib/purchases/purchase-invoice-card.vm";
import type { PurchaseProblemPanelVm } from "@/lib/purchases/purchase-problem";
import type { PurchaseCardVm } from "@/lib/purchases/purchases.vm";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { Notice } from "@auction/ui/lax/notice";
import { StatusBadge } from "@auction/ui/lax/status-badge";
import { pageTitleClass } from "@auction/ui/lax/styles";
import { TextLink } from "@auction/ui/lax/text-link";
import { cn } from "@auction/ui/lib/utils";
import { OfficialTime } from "@auction/ui/time";
import Link from "next/link";
import { DeliveryPanel } from "./delivery-panel";
import { PurchaseInvoiceCard, ReplacedInvoice } from "./purchase-invoice-card";

/** Where "Choose delivery" in the hand-over notice scrolls to. */
export const DELIVERY_ANCHOR = "delivery";

/** The steps as a vertical line: done steps filled, the current one ringed. */
function Progress({ card }: { card: PurchaseCardVm }) {
  if (!card.steps) return <p className="text-lax-14 text-lax-fg">{card.statusNote}</p>;
  return (
    <ol className="flex flex-col">
      {card.steps.map((step, index) => {
        const last = index === (card.steps?.length ?? 0) - 1;
        return (
          <li key={step.id} className="relative flex gap-3 pb-5 last:pb-0">
            {last ? null : (
              <span aria-hidden className="absolute top-4 bottom-0 left-[5px] w-px bg-lax-line" />
            )}
            <span
              aria-hidden
              className={cn(
                "relative mt-1 size-[11px] shrink-0 rounded-full border",
                step.progress === "done" && "border-lax-success-dot bg-lax-success-dot",
                step.progress === "current" &&
                  "border-lax-ink bg-lax-ink ring-4 ring-lax-neutral-bg",
                step.progress === "upcoming" && "border-lax-line-strong bg-lax-surface",
              )}
            />
            <div className="min-w-0">
              <p
                className={cn(
                  "text-lax-14",
                  step.progress === "upcoming" ? "text-lax-muted" : "font-medium text-lax-fg",
                )}
              >
                {step.label}
                <span className="sr-only">
                  {step.progress === "done" ? ", done" : step.progress === "current" ? ", now" : ""}
                </span>
              </p>
              {step.progress === "current" && card.statusNote ? (
                <div className="text-lax-13 text-lax-muted">
                  {card.dueMoment ? (
                    <OfficialTime instant={card.dueMoment.iso} officialZone={card.dueMoment.zone}>
                      {card.statusNote}
                    </OfficialTime>
                  ) : (
                    card.statusNote
                  )}
                </div>
              ) : step.date ? (
                <p className="text-lax-13 text-lax-muted">{step.date}</p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * A purchase on its own page: the progress, the delivery panel, what was paid and the
 * documents. The one step that needs the reader (pay, or provide documents) sits under the
 * title.
 */
export function PurchaseDetail({
  card,
  subtitle,
  panel,
  problem,
  handover,
  shipperEmail,
  invoiceCard,
  replacedInvoice = null,
}: {
  card: PurchaseCardVm;
  subtitle: string;
  /** `null` when the account's delivery state could not be read. */
  panel: DeliveryPanelVm | null;
  /** The open report on this purchase, or `null` when none is open. */
  problem: PurchaseProblemPanelVm | null;
  /** "Paid. Thank you." and the next step, for a person sent here after paying; else `null`. */
  handover?: PurchaseHandoverVm | null;
  shipperEmail: string;
  /** The invoice card: Books' invoice once it issues one, else LAX's own as before. */
  invoiceCard: PurchaseInvoiceCardVm;
  /** The cancelled invoice this sale was re-invoiced from, when there is one. */
  replacedInvoice?: ReplacedInvoiceVm | null;
}) {
  const action = card.payable
    ? { label: `Pay ${card.amount}`, href: dashboardCheckoutLotUrl(card.lotId) }
    : card.primaryAction && !(panel && card.state === "choose-delivery")
      ? card.primaryAction
      : null;
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            {card.image ? (
              // The work whole on a paper mat, never cropped to a square.
              <span
                aria-hidden
                className="relative hidden size-20 shrink-0 overflow-hidden rounded-lax-card bg-lax-paper p-2 ring-1 ring-lax-line ring-inset sm:block"
              >
                <MediaImage
                  src={card.image}
                  alt=""
                  sizes="80px"
                  className="size-full"
                  imgClassName="object-contain"
                />
              </span>
            ) : null}
            <div className="min-w-0">
              <h1 className={pageTitleClass} data-page-title="">
                {card.title}
              </h1>
              <p className="mt-1 text-lax-14 text-lax-muted">{subtitle}</p>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-3">
            <StatusBadge tone={card.badge.tone} shape={card.badge.shape}>
              {card.badge.label}
            </StatusBadge>
            {action ? (
              <ButtonLink href={action.href} Link={Link} variant="primary">
                {action.label}
              </ButtonLink>
            ) : null}
          </div>
        </div>
      </div>
      {handover ? (
        <Notice
          tone="success"
          title={handover.title}
          actions={
            handover.action ? (
              <ButtonLink href={handover.action.href} Link={Link} variant="secondary">
                {handover.action.label}
              </ButtonLink>
            ) : undefined
          }
        >
          {handover.detail}
        </Notice>
      ) : null}
      {card.collectBy ? (
        <Notice
          tone={card.collectBy.state === "upcoming" ? "info" : "warning"}
          title={card.collectBy.title}
          actions={
            <ButtonLink href={card.collectBy.bookHref} Link={Link} variant="secondary">
              {COLLECT_COPY.entry.button}
            </ButtonLink>
          }
        >
          <p>{card.collectBy.body}</p>
          <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
            <TextLink href={COLLECT_COPY.collectBy.storagePolicyHref} Link={Link}>
              {COLLECT_COPY.collectBy.storagePolicy}
            </TextLink>
            {card.collectBy.state === "overdue" ? (
              <TextLink href={COLLECT_COPY.collectBy.emailHref}>
                {COLLECT_COPY.collectBy.email}
              </TextLink>
            ) : null}
          </p>
        </Notice>
      ) : null}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-6">
          <WorkspacePanel title="Progress">
            <Progress card={card} />
          </WorkspacePanel>
          {panel ? (
            <div id={DELIVERY_ANCHOR} className="scroll-mt-24">
              <WorkspacePanel title="Delivery">
                <DeliveryPanel lotId={card.lotId} panel={panel} shipperEmail={shipperEmail} />
              </WorkspacePanel>
            </div>
          ) : null}
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <WorkspacePanel title="Payment">
            <dl className="flex flex-col gap-2 text-lax-14">
              {card.breakdown.map((line) => (
                <div key={line.label} className="flex justify-between gap-4">
                  <dt className="min-w-0 text-lax-muted">
                    {line.label}
                    {line.detail ? (
                      <span className="block text-lax-13 leading-5 text-lax-muted">
                        {line.detail}
                      </span>
                    ) : null}
                  </dt>
                  <dd className="text-right tabular-nums text-lax-fg">{line.value}</dd>
                </div>
              ))}
              <div className="mt-2 flex justify-between gap-4 border-t border-lax-line pt-3 font-semibold">
                <dt className="text-lax-fg">
                  {card.amountLabel.charAt(0).toUpperCase()}
                  {card.amountLabel.slice(1)}
                </dt>
                <dd className="tabular-nums text-lax-fg">{card.amount}</dd>
              </div>
            </dl>
          </WorkspacePanel>
          <WorkspacePanel title="Documents">
            <PurchaseInvoiceCard card={invoiceCard} />
            {replacedInvoice ? <ReplacedInvoice replaced={replacedInvoice} /> : null}
          </WorkspacePanel>
          {problem ? (
            <WorkspacePanel title={problem.title}>
              <p className="text-lax-14 font-medium text-lax-fg">Reference {problem.reference}</p>
              <dl className="mt-3 flex flex-col gap-2 text-lax-14">
                {problem.facts.map((fact) => (
                  <div key={fact.label} className="flex justify-between gap-4">
                    <dt className="text-lax-muted">{fact.label}</dt>
                    <dd className="text-lax-fg">{fact.value}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-lax-13 text-lax-muted">{problem.nextStep}</p>
            </WorkspacePanel>
          ) : card.problemHref ? (
            <Link
              href={card.problemHref}
              className="w-fit text-lax-14 text-lax-fg underline underline-offset-4"
            >
              Report a problem
            </Link>
          ) : null}
        </div>
      </div>
    </div>
  );
}
