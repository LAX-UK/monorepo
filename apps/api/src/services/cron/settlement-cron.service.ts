import { ensureSoldLotInvoices } from "@auction/finance-runtime";
import type { IRepositoryFactory } from "@auction/persistence/interfaces";
import type { Env } from "../../env.js";
import { createBaseLogger } from "../../lib/logger.js";
import { recordMoneyPathEvent } from "../../middleware/metrics.js";
import type { XeroPayoutBillWriter } from "../accounting/xero-payout-bill.writer.js";
import type { IPayoutSettlementService } from "../interfaces/payout.js";
import type { IStripeConnectService } from "../interfaces/stripe-connect.js";
import type { LotInvoiceInitiationService } from "../lot-invoice-initiation.service.js";

export class SettlementCronService {
  constructor(
    private readonly payoutSettlementService: IPayoutSettlementService,
    private readonly stripeConnectService: IStripeConnectService,
    private readonly xeroPayoutBillWriter: XeroPayoutBillWriter | null,
    private readonly lotInvoiceInitiationService: LotInvoiceInitiationService,
    private readonly repoFactory: IRepositoryFactory,
    private readonly env: Env,
  ) {}

  async runBulkSettlement() {
    const log = createBaseLogger(this.env).child({ component: "bulk_payout_settlement" });
    return this.payoutSettlementService.runBulkSettlementWithTransfers(null, {
      initiateTransfer: (payoutId, opts) =>
        this.stripeConnectService.initiateTransfer(payoutId, opts),
      onEntityOutcome: (row) => {
        log.info(
          {
            legalEntityId: row.legalEntityId,
            payoutId: row.payoutId,
            outcome: row.outcome,
            resume: row.resume ?? false,
            reason: row.reason,
            stripeErrorCode: row.stripeErrorCode,
          },
          "bulk_payout_settlement_entity",
        );
      },
    });
  }

  async syncXeroPayoutBill(payoutId: string) {
    if (this.env.XERO_API_WRITES_DISABLED) {
      return { ok: false as const, error: "xero_api_writes_disabled" };
    }
    if (!this.xeroPayoutBillWriter) {
      return { ok: false as const, error: "xero_payout_bill_disabled" };
    }
    const data = await this.xeroPayoutBillWriter.syncPaidPayout(payoutId);
    return { ok: true as const, data };
  }

  async ensureLotInvoice(lotId: string) {
    const data = await this.lotInvoiceInitiationService.ensureForLot(lotId);
    return data;
  }

  ensureLotInvoices() {
    return ensureSoldLotInvoices({
      lots: this.repoFactory.root.lot,
      invoices: this.lotInvoiceInitiationService,
      observer: {
        backlogTruncated: (info) => {
          recordMoneyPathEvent("ensure_lot_invoices_backlog_truncated");
          createBaseLogger(this.env)
            .child({ component: "ensure_lot_invoices" })
            .warn(info, "ensure_lot_invoices_backlog_truncated");
        },
      },
    });
  }
}
