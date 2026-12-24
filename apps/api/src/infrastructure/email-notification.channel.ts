import { LONDON_TIME_ZONE } from "@auction/datetime";
import type { TemplateName, TemplateVarsByName } from "@auction/email";
import { RecipientClock, formatMoneyMajor } from "@auction/email";
import type { IEmailService } from "@auction/email";
import type {
  IInvoiceDetailsReader,
  IRecipientZoneReader,
  IUserRepository,
} from "@auction/persistence/interfaces";
import { emailTemplateIsSent, notificationTypeToTemplate } from "@auction/persistence/lib";
import { lotPath } from "@auction/types";
import {
  OPT_OUT_TYPES,
  type OptOutType,
  createUnsubscribeToken,
} from "../lib/email-unsubscribe-token.js";
import type { ClosingSoonEmailPlanner } from "../services/closing-soon/closing-soon-email.planner.js";
import type {
  INotificationChannel,
  NotificationPayload,
} from "../services/interfaces/notification-channel.js";
import {
  notificationLotTitle,
  notificationLotWebPath,
  notificationWebPath,
} from "../services/notification-payload.js";
import type {
  IPaymentInvoiceDetails,
  PaymentInvoiceDetails,
  PaymentInvoiceLookup,
} from "./payment-invoice-details.reader.js";
import { paymentInvoiceVars } from "./payment-invoice-vars.js";

/** Where a person goes with a question about an unpaid purchase. */
const SUPPORT_EMAIL = "support@lax.bid";

const OPT_OUTABLE: ReadonlySet<string> = new Set(OPT_OUT_TYPES);

/** The first word of a person's name, for "Hi Maya"; `null` when there is none. */
function firstName(name: string): string | null {
  return name.trim().split(/\s+/)[0] || null;
}

const PAYMENT_METHOD_WORDS: Record<"card" | "bank_transfer", string> = {
  card: "Card",
  bank_transfer: "Bank transfer",
};

/** The receipt's invoice lines and payment method when one payment settled several invoices. */
function receiptBreakdown(meta: NotificationPayload["meta"]): {
  lines?: { title: string; amount: string }[];
  paymentMethod?: string;
} {
  const lines = meta?.receiptLines;
  return {
    ...(lines?.length
      ? {
          lines: lines.map((line) => ({
            title:
              line.lotNumber != null ? `Lot ${line.lotNumber} · ${line.lotTitle}` : line.lotTitle,
            amount: formatMoneyMajor(line.amount, meta?.currency) ?? line.amount,
          })),
        }
      : {}),
    ...(meta?.paymentMethod ? { paymentMethod: PAYMENT_METHOD_WORDS[meta.paymentMethod] } : {}),
  };
}

export class EmailNotificationChannel implements INotificationChannel {
  readonly channelKind = "email" as const;

  constructor(
    private readonly email: IEmailService,
    private readonly users: IUserRepository,
    private readonly apiBaseUrl: string,
    private readonly unsubscribeSecret: string,
    /** An organisation's billing email: invoices are copied there. */
    private readonly invoiceDetails: IInvoiceDetailsReader,
    /** Where each recipient's LAX Account says they are, so times show on their clock too. */
    private readonly zones: IRecipientZoneReader,
    /** LAX Account's time zone setting: the link in the footer under a local time. */
    private readonly changeZoneUrl: string,
    /** What the payment-due email says about an invoice: its stored lines, number and bill-to. */
    private readonly paymentInvoices: IPaymentInvoiceDetails,
    /** LAX Account's address book: where a person adds the billing address for their invoices. */
    private readonly addressBookUrl: string,
    private readonly now: () => Date = () => new Date(),
    /** Builds the closing-soon email at send time; without it that email is never built. */
    private readonly closingSoon: ClosingSoonEmailPlanner | null = null,
  ) {}

  supports(type: string): boolean {
    const template = notificationTypeToTemplate(type);
    // A template that is built but not sent yet (closing soon) is skipped, not rendered.
    return template !== null && emailTemplateIsSent(template);
  }

  async send(userId: string, payload: NotificationPayload): Promise<void> {
    const template = notificationTypeToTemplate(payload.type) as TemplateName | null;
    if (!template || !emailTemplateIsSent(template)) return;
    // The receipt is worded for the buyer ("we received your payment"); the seller side of the same
    // event has no email template, so sellers are told in-app and by push only.
    if (template === "payment-receipt" && payload.meta?.audience === "seller") return;
    const recipient = await this.users.findById(userId);
    if (!recipient) return;
    const clock = new RecipientClock(
      (await this.zones.zonesFor([userId])).get(userId) ?? null,
      this.now(),
      this.changeZoneUrl,
    );
    if (template === "lot-closing-soon") {
      await this.sendClosingSoon(userId, payload, recipient, clock);
      return;
    }
    let invoice: PaymentInvoiceDetails | null = null;
    if (template === "payment-invoice") {
      const found = await this.invoiceFor(payload, userId);
      // An invoice this notice may not show (cancelled, or another lot's or account's) is not sent.
      if (found.kind === "skip") return;
      invoice = found.details;
    }
    const emailKey = payload.meta?.emailIdempotencyKey ?? payload.meta?.outboxIdempotencyKey;
    await this.email.enqueue({
      template,
      to: recipient.email,
      userId,
      category: "transactional",
      // The outbox row's own key keeps a retry (a push failing after the email went out) from
      // sending the email again.
      ...(emailKey ? { idempotencyKey: emailKey } : {}),
      vars: this.varsFor(template, payload, recipient.name, userId, clock, invoice) as never,
    });
    if (template === "payment-invoice" || template === "payment-reminder") {
      await this.copyInvoiceToBilling(template, payload, recipient.email);
    }
  }

  /**
   * The closing-soon email, built now from the lot and the person's own bids. A skip is not an
   * error: the row is done and nothing retries it. Once queued, every lot it covers is recorded durably as sent.
   */
  private async sendClosingSoon(
    userId: string,
    payload: NotificationPayload,
    recipient: { email: string; name: string },
    clock: RecipientClock,
  ) {
    if (!this.closingSoon || !payload.lotId) return;
    const plan = await this.closingSoon.plan({
      emailChannel: this,
      userId,
      legalEntityId: payload.legalEntityId,
      notificationType: payload.type,
      lotId: payload.lotId,
      runLotIds: payload.meta?.closingSoon?.runLotIds ?? [payload.lotId],
      ...(payload.meta?.closingSoon?.accountByLot
        ? { accountByLot: payload.meta.closingSoon.accountByLot }
        : {}),
      clock,
      lotUrl: (lot) => `${this.baseUrl()}${lotPath(lot)}`,
      now: this.now(),
    });
    if (plan.kind === "skip") {
      // Skipped, not failed: the row is acknowledged and not retried.
      console.info("[closing-soon-email] skipped", { lotId: payload.lotId, reason: plan.reason });
      return;
    }
    try {
      await this.email.enqueue({
        template: "lot-closing-soon",
        to: recipient.email,
        userId,
        category: "transactional",
        idempotencyKey: plan.idempotencyKey,
        vars: {
          ...plan.vars,
          userName: firstName(recipient.name),
          unsubscribeUrl: this.unsubscribeUrl(userId, payload.type),
          manageUrl: this.manageUrl(),
        },
      });
    } catch (err) {
      // Nothing was queued: give the run back so a later row of it can send the email. A failed
      // release must not hide the error that matters, so it is logged and the enqueue error is rethrown.
      try {
        await this.closingSoon.releaseClaim(plan.claimKey);
      } catch (releaseErr) {
        console.error("[closing-soon-email] could not release the run claim", {
          lotId: payload.lotId,
          error: releaseErr,
        });
      }
      throw err;
    }
    await this.closingSoon.markSent(userId, plan.coveredLotIds, plan.idempotencyKey);
  }

  /**
   * An organisation's invoice also goes to the billing email its finance team set, once per
   * payment, unless that is the member's own address. The member keeps their copy: there is no
   * cc in the outbox, so the billing inbox gets its own message.
   */
  private async copyInvoiceToBilling(
    template: "payment-invoice" | "payment-reminder",
    payload: NotificationPayload,
    memberEmail: string,
  ) {
    if (!payload.legalEntityId) return;
    const details = await this.invoiceDetails.find(payload.legalEntityId);
    const billingEmail = details?.billingEmail;
    if (!billingEmail || billingEmail.toLowerCase() === memberEmail.toLowerCase()) return;
    // The billing inbox is the finance team's own address, so it gets the payer's full copy.
    let invoice: PaymentInvoiceDetails | null = null;
    if (template === "payment-invoice") {
      const found = await this.invoiceFor(payload, null);
      if (found.kind === "skip") return;
      invoice = found.details;
    }
    const invoiceRef = payload.meta?.paymentId ?? payload.lotId ?? null;
    // Once per invoice for the invoice email, once per step for each reminder.
    const step = template === "payment-reminder" ? payload.meta?.reminderStep : undefined;
    const key = invoiceRef ? `${invoiceRef}${step ? `:${step}` : ""}` : null;
    await this.email.enqueue({
      template,
      to: billingEmail,
      recipientResolution: "snapshot",
      category: "transactional",
      ...(key ? { idempotencyKey: `${template}-billing:${payload.legalEntityId}:${key}` } : {}),
      // The billing inbox is not the member: it has no saved zone, so it sees official times only.
      vars: this.varsFor(template, payload, "", "", this.officialOnlyClock(), invoice) as never,
    });
  }

  private varsFor(
    template: TemplateName,
    payload: NotificationPayload,
    userName: string,
    userId: string,
    clock: RecipientClock,
    invoice: PaymentInvoiceDetails | null = null,
  ): TemplateVarsByName[TemplateName] {
    const lotUrl = this.lotUrl(payload);
    const lotTitle = notificationLotTitle(payload);
    const unsubscribeUrl = this.unsubscribeUrl(userId, payload.type);
    switch (template) {
      case "bid-outbid":
        return {
          userName,
          lotTitle,
          lotUrl,
          currentBid: formatMoneyMajor(payload.meta?.bidAmount, payload.meta?.currency),
          // Essential: no unsubscribe link or header, only where to manage the other emails.
          manageUrl: this.manageUrl(),
        };
      case "lot-won": {
        const m = payload.meta;
        const hammerPrice = formatMoneyMajor(m?.hammerPrice, m?.currency);
        const totalDue = formatMoneyMajor(m?.totalDue, m?.currency);
        return {
          userName,
          lotTitle,
          lotUrl,
          winningBid: formatMoneyMajor(m?.bidAmount ?? m?.hammerPrice, m?.currency),
          // The call to action is paying for this lot, not browsing it.
          paymentUrl: payload.lotId
            ? `${this.baseUrl()}/purchases/checkout/${encodeURIComponent(payload.lotId)}`
            : `${this.baseUrl()}/purchases/checkout`,
          manageUrl: this.manageUrl(),
          ...(hammerPrice ? { hammerPrice } : {}),
          ...(totalDue ? { totalDue } : {}),
        };
      }
      case "lot-ended-seller":
        return {
          userName,
          lotTitle,
          lotUrl,
          outcome: payload.meta?.outcome === "sold" ? "sold" : "unsold",
          hammerPrice: formatMoneyMajor(payload.meta?.hammerPrice, payload.meta?.currency),
          saleUrl: `${this.baseUrl()}/selling/consignments`,
          unsubscribeUrl,
        };
      case "lot-fulfilment-update":
        return {
          userName,
          lotTitle,
          heading: payload.title,
          message: payload.message,
          purchaseUrl: `${this.baseUrl()}/purchases`,
        };
      case "payment-receipt":
        return {
          userName,
          lotTitle,
          amount: formatMoneyMajor(payload.meta?.amount, payload.meta?.currency),
          receiptUrl: `${this.baseUrl()}/purchases`,
          ...receiptBreakdown(payload.meta),
        };
      case "payment-invoice":
        if (!invoice) throw new Error("payment_invoice_email_without_invoice");
        return paymentInvoiceVars({
          details: invoice,
          userName,
          clock,
          // The purchase page, in the account the invoice belongs to, whether or not the payment
          // has a checkout link; signing in returns the person to it.
          invoiceUrl: payload.lotId
            ? this.accountUrl(payload, `/purchases/${encodeURIComponent(payload.lotId)}`)
            : this.accountUrl(payload, "/purchases"),
          addBillingAddressUrls: {
            individual: this.addressBookUrl,
            organisation: `${this.accountUrl(payload, "/organisation")}#invoice-details-heading`,
          },
        });
      case "submission-approved":
      case "submission-converted": {
        const submissionUrl = this.absoluteWebPath(payload);
        return {
          userName,
          submissionTitle: payload.message.match(/"(.+?)"/)?.[1] ?? "Your item",
          submissionUrl,
          unsubscribeUrl,
        };
      }
      case "submission-rejected": {
        const submissionUrl = this.absoluteWebPath(payload);
        const submissionId = payload.submissionId;
        const resubmitUrl = submissionId
          ? `${this.apiBaseUrl.replace(/\/$/, "")}/selling/new?fromRejected=${encodeURIComponent(submissionId)}`
          : submissionUrl;
        return {
          userName,
          submissionTitle: payload.message.match(/"(.+?)"/)?.[1] ?? "Your item",
          submissionUrl,
          resubmitUrl,
          reasonSummary: payload.message.includes(": ")
            ? payload.message.split(": ").slice(1).join(": ")
            : null,
          unsubscribeUrl,
        };
      }
      case "submission-changes-requested": {
        return {
          userName,
          submissionTitle: payload.message.match(/"(.+?)"/)?.[1] ?? "Your item",
          submissionUrl: this.absoluteWebPath(payload),
          note: payload.message.includes(": ")
            ? payload.message.split(": ").slice(1).join(": ")
            : null,
          unsubscribeUrl,
        };
      }
      case "consignment-agreement-reminder": {
        return {
          userName,
          submissionTitle: payload.message.match(/"(.+?)"/)?.[1] ?? "Your item",
          submissionUrl: this.absoluteWebPath(payload),
          unsubscribeUrl,
        };
      }
      case "consignment-update": {
        return {
          userName,
          heading: payload.title,
          message: payload.message,
          submissionUrl: this.absoluteWebPath(payload),
          unsubscribeUrl,
        };
      }
      case "submission-draft-reminder": {
        const staleMatch = payload.message.match(/(\d+) days/);
        return {
          userName,
          submissionTitle: payload.message.match(/"(.+?)"/)?.[1] ?? "Your item",
          submissionUrl: this.absoluteWebPath(payload),
          staleDays: staleMatch ? Number(staleMatch[1]) : 7,
          unsubscribeUrl,
        };
      }
      case "watched-lot-reminder": {
        const reminder = payload.meta?.watchedLotReminder;
        const closes = reminder?.closesAt ? new Date(reminder.closesAt) : null;
        const closesAt =
          closes && !Number.isNaN(closes.getTime())
            ? clock.moment(closes, reminder?.saleTimeZone ?? LONDON_TIME_ZONE)
            : null;
        return {
          userName,
          lotTitle,
          lotUrl,
          unsubscribeUrl,
          kind: reminder?.kind ?? "hour_before_close",
          note: reminder?.note ?? null,
          closesAt,
          ...(closesAt && clock.zoneNote ? { zoneNote: clock.zoneNote } : {}),
        };
      }
      case "payment-reminder": {
        const m = payload.meta;
        const dueAt = m?.dueAt ? new Date(m.dueAt) : null;
        const due =
          dueAt && !Number.isNaN(dueAt.getTime()) ? clock.moment(dueAt, LONDON_TIME_ZONE) : null;
        return {
          userName,
          step: m?.reminderStep ?? "overdue",
          lotTitle,
          ...(m?.privateSale ? { itemLabel: "Work" as const } : {}),
          amount: formatMoneyMajor(m?.amount, m?.currency) ?? payload.message,
          dueDate: m?.dueDate ?? "",
          ...(due ? { due } : {}),
          ...(due && clock.zoneNote ? { zoneNote: clock.zoneNote } : {}),
          payUrl: payload.lotId
            ? `${this.baseUrl()}/purchases/checkout/${encodeURIComponent(payload.lotId)}`
            : `${this.baseUrl()}/purchases`,
          supportContactEmail: SUPPORT_EMAIL,
          held: m?.heldReason ?? null,
          actionUrl:
            m?.heldReason === "identity_verification_required"
              ? `${this.baseUrl()}/verify-identity`
              : null,
        };
      }
      case "buyer-default-notice": {
        const m = payload.meta;
        const audience =
          m?.audience === "seller" || m?.audience === "underbidder" ? m.audience : "buyer";
        const target = {
          buyer: { url: `${this.baseUrl()}/purchases`, label: "View your purchases" },
          seller: {
            url: `${this.baseUrl()}/selling/consignments`,
            label: "View your consignments",
          },
          underbidder: { url: lotUrl, label: "View the lot" },
        }[audience];
        return {
          userName,
          audience,
          lotTitle,
          amount: formatMoneyMajor(m?.amount, m?.currency) ?? "",
          outcome: m?.defaultOutcome ?? "returned_to_inventory",
          buyerRestricted: m?.buyerRestricted === true,
          actionUrl: target.url,
          actionLabel: target.label,
          supportContactEmail: SUPPORT_EMAIL,
        };
      }
      case "payout-bank-changed-notice":
        return {
          userName,
          entityName: payload.meta?.organisationName ?? "your organisation",
          bankLast4: payload.meta?.bankLast4 ?? null,
          payoutsUrl: `${this.baseUrl()}/organisation/payouts`,
        };
      case "access-requested-notice": {
        const ask = payload.meta?.accessRequest;
        return {
          recipientFirstName: firstName(userName),
          requesterName: ask?.requesterName ?? "A member",
          entityName: payload.meta?.organisationName ?? "your organisation",
          requested: ask?.requested ?? "more access",
          reason: ask?.reason ?? null,
          teamUrl: this.accountUrl(payload, "/team"),
        };
      }
      case "access-request-decided-notice": {
        const ask = payload.meta?.accessRequest;
        return {
          recipientFirstName: firstName(userName),
          entityName: payload.meta?.organisationName ?? "your organisation",
          approved: ask?.approved === true,
          grantedRole: ask?.grantedRole ?? null,
          note: ask?.note ?? null,
          workspaceUrl: this.accountUrl(payload, "/home"),
        };
      }
      default:
        throw new Error(`Notification payload cannot render template ${template}`);
    }
  }

  /**
   * The stored invoice behind a payment-due notice, as the recipient may see it (`null` is the
   * billing inbox). When there is none the lookup says skip and nothing is sent: an email with
   * invented figures is worse than none, and retrying cannot create the invoice.
   */
  private invoiceFor(
    payload: NotificationPayload,
    recipientUserId: string | null,
  ): Promise<PaymentInvoiceLookup> {
    return this.paymentInvoices.forPayment({
      paymentId: payload.meta?.paymentId ?? null,
      lotId: payload.lotId ?? null,
      buyerLegalEntityId: payload.legalEntityId,
      recipientUserId,
    });
  }

  /** Settings, Alerts: where email preferences are managed. */
  private manageUrl(): string {
    return `${this.baseUrl()}/settings#alerts`;
  }

  private officialOnlyClock(): RecipientClock {
    return new RecipientClock(null, this.now(), this.changeZoneUrl);
  }

  private baseUrl(): string {
    return this.apiBaseUrl.replace(/\/$/, "");
  }

  /**
   * A workspace page opened in the notice's account: the switch to it happens on arrival, the
   * same way opening the notification in the product does.
   */
  private accountUrl(payload: NotificationPayload, path: string): string {
    const account = payload.legalEntityId
      ? `?account=${encodeURIComponent(payload.legalEntityId)}`
      : "";
    return `${this.baseUrl()}${path}${account}`;
  }

  private lotUrl(payload: NotificationPayload): string {
    return this.absoluteWebPath(payload);
  }

  private absoluteWebPath(payload: NotificationPayload): string {
    const base = this.apiBaseUrl.replace(/\/$/, "");
    const path = notificationWebPath(payload) ?? notificationLotWebPath(payload);
    return path ? `${base}${path}` : base;
  }

  private unsubscribeUrl(userId: string, type: string): string {
    const base = this.apiBaseUrl.replace(/\/$/, "");
    const token = createUnsubscribeToken(
      OPT_OUTABLE.has(type)
        ? {
            scope: "type",
            userId,
            notificationType: type as OptOutType,
          }
        : { scope: "global", userId },
      this.unsubscribeSecret,
    );
    // One address for the body link and the List-Unsubscribe header: a GET opens the page, and a
    // mail app's one-click POST (RFC 8058) unsubscribes.
    return `${base}/unsubscribe/one-click?t=${encodeURIComponent(token)}`;
  }
}
