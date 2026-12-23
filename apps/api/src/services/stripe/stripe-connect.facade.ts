import type { PayoutTransferConfirmation } from "@auction/finance-runtime";
import type {
  IConnectTransferRepository,
  ITransactionRunner,
} from "@auction/persistence/interfaces";
import type { ILegalEntityConnectRepository } from "@auction/persistence/interfaces";
import type { IPayoutRepository } from "@auction/persistence/interfaces";
import type { LegalEntityMemberRole } from "@auction/types";
import type { Redis } from "ioredis";
import type Stripe from "stripe";
import type { Env } from "../../env.js";
import type { IStripeClientFactory } from "../../lib/stripe-client.js";
import type { IDomainEventSink } from "../domain-event-sink.js";
import type { IPayoutService } from "../interfaces/payout.js";
import type {
  AccountLink,
  ConnectAccountStatus,
  CreateAccountResult,
  IStripeConnectService,
  InitiateTransferOptions,
  InitiateTransferResult,
  TransferAdoptionVerification,
} from "../interfaces/stripe-connect.js";
import { ConnectAccountService } from "./connect/connect-account.service.js";
import type { ConnectBankChangeHandler } from "./connect/connect-bank-change.handler.js";
import { ConnectLifecyclePromoter } from "./connect/connect-lifecycle-promoter.js";
import { ConnectLinkService } from "./connect/connect-link.service.js";
import type { ConnectPayoutFailedHandler } from "./connect/connect-payout-failed.handler.js";
import {
  type ConnectClientConfig,
  ConnectSessionService,
  type ConnectSessionSurface,
} from "./connect/connect-session.service.js";
import { ConnectTransferService } from "./connect/connect-transfer.service.js";
import { ConnectWebhookHandler } from "./connect/connect-webhook.handler.js";

/** Facade composing Connect sub-services (SRP split). */
export class StripeConnectFacade implements IStripeConnectService {
  private readonly accountService: ConnectAccountService;
  private readonly sessionService: ConnectSessionService;
  private readonly linkService: ConnectLinkService;
  private readonly webhookHandler: ConnectWebhookHandler;
  private readonly transferService: ConnectTransferService;

  constructor(
    env: Env,
    transactionRunner: ITransactionRunner,
    payoutService: IPayoutService,
    connectTransferRepository: IConnectTransferRepository,
    legalEntityConnectRepository: ILegalEntityConnectRepository,
    stripeFactory: IStripeClientFactory,
    payoutRepository?: IPayoutRepository,
    domainEventSink?: IDomainEventSink,
    redis?: Redis,
    bankChange?: Pick<ConnectBankChangeHandler, "handle">,
    transferConfirmation?: Pick<PayoutTransferConfirmation, "recordTransferCreated">,
    payoutFailed?: Pick<ConnectPayoutFailedHandler, "handle">,
  ) {
    const factory = stripeFactory;
    const lifecyclePromoter = new ConnectLifecyclePromoter(
      legalEntityConnectRepository,
      domainEventSink,
    );
    this.accountService = new ConnectAccountService(
      env,
      transactionRunner,
      legalEntityConnectRepository,
      legalEntityConnectRepository,
      factory,
      lifecyclePromoter,
      redis,
    );
    this.sessionService = new ConnectSessionService(env, legalEntityConnectRepository, factory);
    this.linkService = new ConnectLinkService(env, legalEntityConnectRepository, factory);
    this.webhookHandler = new ConnectWebhookHandler(
      transactionRunner,
      factory,
      this.accountService,
      bankChange,
      payoutFailed,
    );
    this.transferService = new ConnectTransferService(
      env,
      transactionRunner,
      factory,
      this.accountService,
      payoutService,
      connectTransferRepository,
      payoutRepository,
      domainEventSink,
      transferConfirmation,
    );
  }

  isConfigured(): boolean {
    return this.sessionService.isConfigured();
  }

  getClientConfig(): ConnectClientConfig {
    return this.sessionService.getClientConfig();
  }

  createAccountSession(
    legalEntityId: string,
    role: LegalEntityMemberRole,
    surface: ConnectSessionSurface,
  ): Promise<{ clientSecret: string }> {
    return this.sessionService.createAccountSession(legalEntityId, role, surface);
  }

  ensureAccount(legalEntityId: string): Promise<CreateAccountResult> {
    return this.accountService.ensureAccount(legalEntityId);
  }

  getStatus(legalEntityId: string): Promise<ConnectAccountStatus> {
    return this.accountService.getStatus(legalEntityId);
  }

  syncAccountFromStripe(legalEntityId: string): Promise<ConnectAccountStatus> {
    return this.accountService.syncAccountFromStripe(legalEntityId);
  }

  applyAccountUpdate(
    account: Stripe.Account,
    tx?: import("@auction/persistence/interfaces").DbTransaction,
  ): Promise<void> {
    return this.accountService.applyAccountUpdate(account, tx);
  }

  applyAccountDeauthorized(
    stripeAccountId: string,
    tx?: import("@auction/persistence/interfaces").DbTransaction,
  ): Promise<void> {
    return this.accountService.applyAccountDeauthorized(stripeAccountId, tx);
  }

  createOnboardingLink(
    legalEntityId: string,
    returnUrl: string,
    refreshUrl: string,
  ): Promise<AccountLink> {
    return this.linkService.createOnboardingLink(legalEntityId, returnUrl, refreshUrl);
  }

  createDashboardLink(legalEntityId: string): Promise<AccountLink> {
    return this.linkService.createDashboardLink(legalEntityId);
  }

  handleConnectedAccountEvent(event: Stripe.Event): Promise<{ processed: boolean }> {
    return this.webhookHandler.handleConnectedAccountEvent(event);
  }

  handleTransferEvent(event: Stripe.Event): Promise<{ processed: boolean }> {
    return this.transferService.handleTransferEvent(event);
  }

  initiateTransfer(
    payoutId: string,
    opts?: InitiateTransferOptions,
  ): Promise<InitiateTransferResult> {
    return this.transferService.initiateTransfer(payoutId, opts);
  }

  verifyTransferForAdoption(
    payoutId: string,
    stripeTransferId: string,
  ): Promise<TransferAdoptionVerification> {
    return this.transferService.verifyTransferForAdoption(payoutId, stripeTransferId);
  }
}
