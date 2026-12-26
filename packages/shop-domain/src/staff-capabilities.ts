export const SHOP_STAFF_CAPABILITIES = [
  "catalogue.write",
  /** Opening artworks, edition runs, artists and categories without changing them. */
  "catalogue.read",
  /** Setting or changing an edition's price. Kept apart from catalogue edits because it is money. */
  "artwork_price.write",
  "sale_authority.write",
  "stock_hold.write",
  "third_party_sale.write",
  "fee.approve",
  "production.write",
  "fulfilment.write",
  "original_sale.write",
  "refund.write",
  "payout.mark_paid",
  "client.read_assigned",
  "client.read_all",
  "purchase_price.read_assigned",
  "settings.write",
  "audit.read",
  "merchandise.read",
  "merchandise.write",
  "stock_hold.override",
  "editorial.write",
  "editorial.publish",
  /** Opening stories, exhibitions, venues, pages and help without changing them. */
  "editorial.read",
  "enquiry.read",
  "enquiry.write",
  "order.read",
  /**
   * Changing an order: today, quoting delivery outside the UK, turning a request down and putting
   * an order the checkout sweep gave up on back in it. Held by
   * the people who run orders (Administrators, operations and account managers); finance sees
   * orders and refunds them, but does not quote.
   */
  "order.write",
  /** Reviewing artists' applications to join the gallery, and accepting or declining them. */
  "artist_application.review",
  /**
   * Correcting a run's edition facts after prints have sold. Administrators only: the orders
   * already paid were described the old way.
   */
  "edition_facts.correct",
  /** Approving the listing of hors commerce proofs, which were not made to be sold. */
  "hors_commerce.approve",
  /**
   * Sending a print owned by someone else in place of the one sold, which moves the seller and
   * the pending payout. Administrators only; swaps within one owner need only `fulfilment.write`.
   */
  "print_swap.cross_owner",
  /**
   * Erasing a guest's personal data on request. Administrators only: it cannot be undone, and it
   * removes the only way to contact the guest about their orders.
   */
  "lead.erase",
  /** Opening the guest leads list and a lead's record: people who sell and follow up. */
  "lead.read",
  /**
   * Seeing the name and address kept on an erased guest's orders for the accounting record. Only
   * the people who handle invoices hold it.
   */
  "retained_invoice_data.read",
  /** Opening the From Zoho queue and an artwork's record in the register, without changing them. */
  "artwork_register.read",
  /** Deciding a conflict between Zoho and LAX on an artwork's record. */
  "artwork_register.review",
  /**
   * Undoing a link between a lax.art original and its Zoho record. Administrators only: the
   * one-place lock and moves stop protecting the artwork until it is linked again.
   */
  "artwork_register.unlink",
  /**
   * Reopening a sale made in the gallery that Zoho reported by mistake. Administrators only: the
   * artwork becomes available to offer again, and the sale is Zoho's to record.
   */
  "artwork_register.reopen_sold",
  /**
   * Clearing a Bid item's restricted material (ivory, tortoiseshell, other CITES, unknown) so it
   * may be offered at auction (zoho-catalogue-master 9.7). Administrators only, with a reason and
   * a recent sign-in; the clearance is for that value and lapses when Zoho's value changes.
   */
  "artwork_register.clear_restricted_material",
  /**
   * Seeing where an artwork physically is and where it has been. Comes with
   * `artwork_register.read`: anyone who can open the record sees its location.
   */
  "artwork_location.read",
  /**
   * Moving an artwork, or a selection of them, to another location. Catalogue editors and
   * Administrators only (owner decision, 17 Nov 2026).
   */
  "artwork_location.move",
  /**
   * Keeping the list of locations: adding, renaming and retiring them. Administrators only: a
   * rename changes how every artwork's history reads.
   */
  "artwork_location.manage",
  /**
   * Adding artist, collection and maker codes to LAX's code registries (design
   * zoho-catalogue-master 10.2). Administrators only: a code is part of every stock code issued
   * under it, so it is never renamed or reused. Anyone who can open From Zoho reads the registries.
   */
  "artwork_code_registry.manage",
  /**
   * Seeing a consignor's agreements on their client page: the places LAX may offer their works,
   * the dates, the lowest price, the commission and the signed file. Comes with reading clients.
   */
  "consignor_agreement.read",
  /**
   * Adding an agreement for a consignor, replacing it with a new version and retiring it, with a
   * recent sign-in. Held by Administrators and Catalogue editors, who offer the works.
   */
  "consignor_agreement.manage",
  /**
   * Opening Finance › Accounting: the documents London Art Exchange Ltd sends to Zoho Books, and
   * its Books connection. Read only.
   */
  "accounting.read",
  /**
   * Trying a refused accounting document again and releasing a parked one, with a recent sign-in.
   * Held by Finance and Administrators.
   */
  "accounting.write",
] as const;

export type ShopStaffCapability = (typeof SHOP_STAFF_CAPABILITIES)[number];

/** LAX Admin's staff roles. `shop_admin` is the Administrator. Mirrors `shop_staff_role`. */
export const SHOP_STAFF_ROLES = [
  "shop_admin",
  "account_manager",
  "broker",
  "operations",
  "finance",
  "catalogue_editor",
  "editor",
  "read_only",
] as const;

export type ShopStaffRole = (typeof SHOP_STAFF_ROLES)[number];

/**
 * What the Read-only role sees: the order, enquiry, merchandise, catalogue and editorial lists and
 * records, with every action closed. No client lists or records, no buying prices and no audit log, whose entries
 * carry prices and personal details.
 */
export const READ_ONLY_CAPABILITIES = [
  "order.read",
  "enquiry.read",
  "merchandise.read",
  "catalogue.read",
  "editorial.read",
  "artwork_register.read",
  "artwork_location.read",
  "accounting.read",
] as const satisfies readonly ShopStaffCapability[];

/**
 * Writing a kind of record includes reading it. The role table below lists only what each role is
 * given; this rule adds the matching read, so no role can write what it cannot open.
 */
export const READ_IMPLIED_BY_WRITE = {
  "catalogue.write": "catalogue.read",
  "editorial.write": "editorial.read",
  "artwork_register.review": "artwork_register.read",
  "order.write": "order.read",
  /**
   * Moving an artwork shows where it is. It does not open the From Zoho register by itself: a role
   * given the move is given the register read beside it, where the Move action sits.
   */
  "artwork_location.move": "artwork_location.read",
  "artwork_location.manage": "artwork_location.read",
  "consignor_agreement.manage": "consignor_agreement.read",
  "accounting.write": "accounting.read",
} as const satisfies Partial<Record<ShopStaffCapability, ShopStaffCapability>>;

/** Reads that come with another read: the second is part of the first's screen. */
export const READ_INCLUDED_IN_READ = {
  "artwork_register.read": "artwork_location.read",
  /**
   * A client's page shows their agreements as a consignor, to everyone who can open it. A broker
   * reads only the clients assigned to them; shop-api checks the client as for the page.
   */
  "client.read_all": "consignor_agreement.read",
  "client.read_assigned": "consignor_agreement.read",
} as const satisfies Partial<Record<ShopStaffCapability, ShopStaffCapability>>;

const IMPLIED: readonly (readonly [string, ShopStaffCapability])[] = [
  ...Object.entries(READ_IMPLIED_BY_WRITE),
  ...Object.entries(READ_INCLUDED_IN_READ),
];

/** Adds every implied read, following chains of them. */
function withImpliedReads(granted: readonly ShopStaffCapability[]): readonly ShopStaffCapability[] {
  const all = new Set(granted);
  let added = true;
  while (added) {
    added = false;
    for (const [held, implied] of IMPLIED)
      if (all.has(held as ShopStaffCapability) && !all.has(implied)) {
        all.add(implied);
        added = true;
      }
  }
  return [...all];
}

const GRANTED_CAPABILITIES: Record<ShopStaffRole, readonly ShopStaffCapability[]> = {
  shop_admin: SHOP_STAFF_CAPABILITIES,
  account_manager: [
    "sale_authority.write",
    "original_sale.write",
    "stock_hold.write",
    "stock_hold.override",
    "client.read_all",
    "enquiry.read",
    "enquiry.write",
    "order.read",
    "order.write",
    "lead.read",
  ],
  broker: [
    "stock_hold.write",
    "client.read_assigned",
    "purchase_price.read_assigned",
    "enquiry.read",
  ],
  operations: [
    "production.write",
    "fulfilment.write",
    "third_party_sale.write",
    "order.read",
    "order.write",
    "enquiry.read",
  ],
  finance: [
    "retained_invoice_data.read",
    "fee.approve",
    "refund.write",
    "payout.mark_paid",
    "audit.read",
    "order.read",
    "artwork_price.write",
    "accounting.write",
  ],
  /**
   * Artworks, edition runs and stock, artists, artists' applications and the From Zoho queue. The
   * people responsible for the catalogue also move artworks (owner decision, 17 Nov 2026), from the
   * From Zoho record and list, so the register read is listed with the move.
   */
  catalogue_editor: [
    "catalogue.write",
    "artist_application.review",
    "artwork_register.review",
    "artwork_register.read",
    "artwork_location.move",
    "consignor_agreement.manage",
  ],
  /** Stories, exhibitions, venues, pages and help, written and published. */
  editor: ["editorial.write", "editorial.publish"],
  read_only: READ_ONLY_CAPABILITIES,
};

const ROLE_CAPABILITIES = Object.fromEntries(
  SHOP_STAFF_ROLES.map((role) => [role, withImpliedReads(GRANTED_CAPABILITIES[role])]),
) as Record<ShopStaffRole, readonly ShopStaffCapability[]>;

export function capabilitiesForRole(role: ShopStaffRole): readonly ShopStaffCapability[] {
  return ROLE_CAPABILITIES[role];
}

/** What a person holding `roles` may do: the union of each role's capabilities. */
export function capabilitiesForRoles(
  roles: readonly ShopStaffRole[],
): ReadonlySet<ShopStaffCapability> {
  const capabilities = new Set<ShopStaffCapability>();
  for (const role of roles)
    for (const capability of ROLE_CAPABILITIES[role]) capabilities.add(capability);
  return capabilities;
}

/** Whether any of `roles` holds `capability`. */
export function rolesHaveCapability(
  roles: readonly ShopStaffRole[],
  capability: ShopStaffCapability,
): boolean {
  return roles.some((role) => ROLE_CAPABILITIES[role].includes(capability));
}

/** The roles that hold `capability`, in role order: for "who can do this" lists. */
export function rolesGranting(capability: ShopStaffCapability): ShopStaffRole[] {
  return SHOP_STAFF_ROLES.filter((role) => ROLE_CAPABILITIES[role].includes(capability));
}

/**
 * The capability that lets staff open the list behind each overview figure. A figure is shown to
 * a person only when they hold the capability, so a count never reaches someone who cannot see
 * the records it counts.
 */
export const OVERVIEW_KPI_CAPABILITY = {
  fulfilmentOpenCount: "fulfilment.write",
  payoutsDueCount: "payout.mark_paid",
  failedRefundsCount: "refund.write",
  activeHoldsCount: "stock_hold.write",
  pendingAuthorityRequestsCount: "sale_authority.write",
  refundsToReviewCount: "payout.mark_paid",
} as const satisfies Record<string, ShopStaffCapability>;

export type OverviewKpiKey = keyof typeof OVERVIEW_KPI_CAPABILITY;

/** Open editions low on stock are shown to the staff who can add prints to them. */
export const OVERVIEW_LOW_STOCK_CAPABILITY: ShopStaffCapability = "catalogue.write";

/** The overview figures a person with `capabilities` may see. */
export function overviewKpiKeysFor(capabilities: ReadonlySet<string>): OverviewKpiKey[] {
  return (Object.keys(OVERVIEW_KPI_CAPABILITY) as OverviewKpiKey[]).filter((key) =>
    capabilities.has(OVERVIEW_KPI_CAPABILITY[key]),
  );
}

/** Which clients a staff member can list: everyone, only those assigned to them, or nobody. */
export type ClientListScope = "all" | "assigned" | "none";

/**
 * The one rule for the Clients page. The nav shows the page and the API answers `GET /clients`
 * from this same scope, so a link is shown exactly when the list behind it will load.
 */
export function clientListScope(capabilities: Iterable<string>): ClientListScope {
  const held = new Set(capabilities);
  if (held.has("client.read_all")) return "all";
  if (held.has("client.read_assigned")) return "assigned";
  return "none";
}
