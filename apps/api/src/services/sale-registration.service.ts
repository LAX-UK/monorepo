import type { IBidIdentityEligibilityGate } from "@auction/bidding-runtime";
import type { ISaleRegistrationRepository } from "@auction/persistence/interfaces";
import type { ILegalEntityRepository } from "@auction/persistence/interfaces";
import type { ISaleRepository } from "@auction/persistence/interfaces";
import type { IDomainEventSink } from "./domain-event-sink.js";
import type { ISaleRegistrationService } from "./interfaces/sale-registration-service.js";
import { SaleRegistrationAdminService } from "./sale-registration/sale-registration-admin.service.js";
import { SaleRegistrationBuyerService } from "./sale-registration/sale-registration-buyer.service.js";
import { createSaleRegistrationContext } from "./sale-registration/sale-registration-context.js";

export type {
  SaleRegistrationAdminRow,
  SaleRegistrationRow,
  SaleRegistrationServiceError,
} from "./interfaces/sale-registration-service.js";

export class SaleRegistrationService implements ISaleRegistrationService {
  private readonly buyer: SaleRegistrationBuyerService;
  private readonly admin: SaleRegistrationAdminService;

  constructor(
    legalEntityRepository: ILegalEntityRepository,
    saleRepo: ISaleRepository,
    registrationRepo: ISaleRegistrationRepository,
    events: IDomainEventSink,
    identityEligibilityGate: IBidIdentityEligibilityGate | null = null,
  ) {
    const ctx = createSaleRegistrationContext({
      registrationRepo,
      saleRepo,
      legalEntityRepository,
      identityEligibilityGate,
    });
    this.buyer = new SaleRegistrationBuyerService(ctx);
    this.admin = new SaleRegistrationAdminService(ctx, events);
  }

  listMineForSale(...args: Parameters<SaleRegistrationBuyerService["listMineForSale"]>) {
    return this.buyer.listMineForSale(...args);
  }

  findMyPaddle(...args: Parameters<SaleRegistrationBuyerService["findMyPaddle"]>) {
    return this.buyer.findMyPaddle(...args);
  }

  requestRegistration(...args: Parameters<SaleRegistrationBuyerService["requestRegistration"]>) {
    return this.buyer.requestRegistration(...args);
  }

  listForSaleAdmin(...args: Parameters<SaleRegistrationAdminService["listForSaleAdmin"]>) {
    return this.admin.listForSaleAdmin(...args);
  }

  approve(...args: Parameters<SaleRegistrationAdminService["approve"]>) {
    return this.admin.approve(...args);
  }

  reject(...args: Parameters<SaleRegistrationAdminService["reject"]>) {
    return this.admin.reject(...args);
  }

  updateBidLimit(...args: Parameters<SaleRegistrationAdminService["updateBidLimit"]>) {
    return this.admin.updateBidLimit(...args);
  }
}
