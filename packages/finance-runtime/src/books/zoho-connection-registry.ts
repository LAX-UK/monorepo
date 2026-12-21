import type { LegalEntity } from "@auction/accounting-domain";

/** What the status card shows about one connected Books organisation. Never a token. */
export interface ZohoConnectionSummary {
  readonly organizationId: string;
  readonly organizationName: string | null;
  readonly legalEntity: LegalEntity | null;
  readonly connectedByUserId: string | null;
  readonly connectedAt: Date | null;
  readonly lastRefreshedAt: Date | null;
  readonly status: "healthy" | "needs_reauth";
  /** A short code such as `zoho_books_invalid_grant`, never Zoho's response text. */
  readonly lastRefreshErrorCode: string | null;
}

export interface ZohoConnectionRecord {
  readonly organizationId: string;
  readonly organizationName: string;
  readonly legalEntity: LegalEntity;
  readonly connectedByUserId: string;
  /** Already sealed: the registry never sees a plaintext token. */
  readonly refreshTokenSealed: string;
}

/**
 * The staff side of the connection table: record who connected which organisation, show it, remove
 * it. The API holds this and nothing that reads a token back; the worker's token store does that.
 */
export interface ZohoConnectionRegistry {
  /**
   * Creates the connection, or replaces the one for the same organisation (status becomes healthy,
   * the last refresh is forgotten). One organisation per legal entity: any other organisation
   * connected for the same entity is removed in the same transaction and returned.
   */
  connect(record: ZohoConnectionRecord): Promise<{ replacedOrganizationIds: readonly string[] }>;
  list(): Promise<readonly ZohoConnectionSummary[]>;
  /** Removes the stored tokens of one organisation. Returns whether there was a connection. */
  disconnect(organizationId: string): Promise<boolean>;
}
