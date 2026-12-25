export type EntityRecipient = {
  email: string;
  userId: string;
  firstName: string | null;
};

/** The people a cancelled sale touched, before they are reduced to one notice each. */
export type SaleCancelledPeople = {
  /** Who bid on the cancelled lots, with the account each bid was for. */
  bidders: { userId: string; legalEntityId: string | null }[];
  /** Clients with an active telephone booking for the sale. */
  telephoneClients: { userId: string; legalEntityId: string }[];
  /** Organisations that consigned the cancelled lots. */
  consignorEntityIds: string[];
  /** People who watched the cancelled lots. */
  watcherUserIds: string[];
};

export interface INotificationFanoutReader {
  listSaleCancelledPeople(lotIds: readonly string[], saleId: string): Promise<SaleCancelledPeople>;
  listEntityRecipients(legalEntityId: string): Promise<EntityRecipient[]>;
  getEntityDisplayName(legalEntityId: string): Promise<string>;
  getPayoutAmounts(payoutId: string): Promise<{ netAmount: string; currency: string } | null>;
  getLotForVoided(lotId: string): Promise<{
    title: string;
    winnerId: string | null;
    sellerLegalEntityId: string | null;
  } | null>;
  getLotTitle(lotId: string): Promise<string | null>;
  /** The lot's number in its sale; `null` when it has none or the lot is gone. */
  getLotNumber(lotId: string): Promise<number | null>;
  getSaleTitle(saleId: string): Promise<string | null>;
  getUserForProxyNotice(
    userId: string,
  ): Promise<{ email: string; name: string | null; firstName: string | null } | null>;
  getWinnerContact(userId: string): Promise<{ email: string; firstName: string | null } | null>;
  getManualReviewContext(
    lotId: string,
    buyerUserId: string,
    sellerLegalEntityId: string,
  ): Promise<{
    lotTitle: string;
    lotReference: string | null;
    buyerEmail: string | null;
    buyerName: string | null;
    sellerEntityName: string;
  }>;
}
