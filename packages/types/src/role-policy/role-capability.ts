/** V1 capabilities used for centralized authorization. */
export type RoleCapability =
  | "platform.admin.full"
  | "finance.read"
  | "finance.platform.write"
  | "finance.entity.write"
  /** Connect and disconnect either company's Zoho Books organisation (Finance › Integrations). */
  | "books_connection.manage"
  /** @deprecated Use finance.platform.write for platform-wide writes. */
  | "finance.write"
  | "user.invite"
  | "auction.manage"
  /** Run the live saleroom: telephone bids, paddles, check-in. Sale editing stays with auction.manage. */
  | "saleroom.operate"
  | "bid.place"
  | "client.submit"
  | "legal_entity.read"
  | "legal_entity.write"
  | "legal_entity.approve"
  | "legal_entity.archive"
  | "artist.read"
  | "artist.review"
  | "artist.merge"
  | "artist.delete"
  | "payout.read"
  | "payout.process"
  | "payout.reverse"
  | "audit.read_pii"
  | "catalogue.write"
  | "specialist.appraise"
  | "operations.fulfilment"
  | "support.respond"
  /** Read private sale enquiries (personal data and the work offered); general enquiries stay with support.respond. */
  | "enquiries.private_sale.read"
  /** Own and progress private sales (deals). */
  | "private_sale.manage"
  /** Read client/staff directory and profile detail (no moderation or role changes). */
  | "client.read"
  /** Read per-client bid transaction history in admin. */
  | "bids.read"
  /** Review and disposition AML/sanctions watchlist screenings. */
  | "aml.review"
  /** MLRO authority: lift/confirm AML holds and approve Source-of-Funds. */
  | "compliance.mlro"
  /**
   * Answer requests for a copy of someone's data: see every request, log one, extend, close or
   * continue it, and open a person's details. Compliance and Administrator only.
   */
  | "data_requests.manage"
  /**
   * Open admin list and record pages without acting on them. Personal data (`audit.read_pii`),
   * client directories, money and every action stay with their own permissions.
   */
  | "admin.read";
