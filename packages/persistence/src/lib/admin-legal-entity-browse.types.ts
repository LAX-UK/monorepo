import type { LegalEntityKind, LegalEntityMemberRole, LegalEntityStatus } from "@auction/types";

export type AdminLegalEntityBrowseRow = {
  id: string;
  displayName: string;
  status: string;
  kind: string;
  subkind: string;
  updatedAt: Date;
  stripeDueCount: number;
  /** The `memberUserId` filter's person's role in the entity; null when not filtering by member. */
  memberRole: LegalEntityMemberRole | null;
};

export type AdminLegalEntityBrowseSummary = {
  total: number;
  byStatus: Record<LegalEntityStatus, number>;
  stripeDueCount: number;
  byKind: Record<LegalEntityKind, number>;
};

export type AdminLegalEntityBrowseResult = {
  rows: AdminLegalEntityBrowseRow[];
  total: number;
  summary: AdminLegalEntityBrowseSummary;
};

export type AdminLegalEntityBrowseParams = {
  q?: string;
  /** When set, only entities created by this user. */
  createdByUserId?: string;
  /** When set, only entities this user is an active member of (any role). */
  memberUserId?: string;
  status?: LegalEntityStatus;
  kind?: LegalEntityKind;
  stripeDue?: boolean;
  limit: number;
  offset: number;
};

export type AdminLegalEntityBrowseFilter = Omit<AdminLegalEntityBrowseParams, "limit" | "offset">;
