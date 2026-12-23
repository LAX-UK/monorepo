import type { IDomainEventSink } from "../domain-event-sink.js";
import type { IAdminStripeConnectApplicationService } from "../interfaces/admin-routes.js";
import type { IStripeConnectService } from "../interfaces/stripe-connect.js";

/**
 * Staff actions on a seller's payout account. Each one is recorded against the staff member and
 * the legal entity before Stripe is called. The hosted onboarding URL is a credential-like value
 * and is never written to the event.
 */
export class AdminStripeConnectApplicationService implements IAdminStripeConnectApplicationService {
  readonly webOrigin: string | undefined;

  constructor(
    private readonly stripe: IStripeConnectService,
    webOrigin: string | undefined,
    private readonly events: IDomainEventSink,
  ) {
    this.webOrigin = webOrigin;
  }

  async syncAccountFromStripe(
    actorUserId: string,
    ...args: Parameters<IStripeConnectService["syncAccountFromStripe"]>
  ) {
    await this.record(actorUserId, args[0], "legal_entity.stripe_connect_sync_requested");
    return this.stripe.syncAccountFromStripe(...args);
  }

  async createOnboardingLink(
    actorUserId: string,
    ...args: Parameters<IStripeConnectService["createOnboardingLink"]>
  ) {
    await this.record(actorUserId, args[0], "legal_entity.stripe_connect_onboarding_link_created");
    return this.stripe.createOnboardingLink(...args);
  }

  private record(actorUserId: string, legalEntityId: string, eventType: string) {
    return this.events.publish({
      aggregateType: "legal_entity",
      aggregateId: legalEntityId,
      eventType,
      payload: { legalEntityId },
      actorUserId,
      actingLegalEntityId: null,
    });
  }
}
