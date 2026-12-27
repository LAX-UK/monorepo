import { londonDayEndExclusive, londonDayStart } from "@auction/datetime";
import type { ExportClientsFilters } from "@auction/validators";
import type { AdminUserListFilter } from "./ports/admin-user.js";

/** Maps export job filters to admin user list filter (export API uses JSON booleans). */
export function mapExportClientsFilters(
  raw: ExportClientsFilters,
  paging: { limit: number; offset: number },
): AdminUserListFilter {
  const filter: AdminUserListFilter = {
    limit: paging.limit,
    offset: paging.offset,
    sort: raw.sort,
  };

  if (raw.q) filter.q = raw.q;
  if (raw.role) filter.role = raw.role;
  if (raw.staffRole) filter.staffRole = raw.staffRole;
  if (raw.accountStatus) filter.accountStatus = raw.accountStatus;
  else if (raw.suspendedOnly) filter.suspendedOnly = true;

  if (raw.emailVerified !== undefined) filter.emailVerified = raw.emailVerified;
  if (raw.emailStatus) filter.emailStatus = raw.emailStatus;
  if (raw.kycStatuses?.length) filter.kycStatuses = raw.kycStatuses;
  else if (raw.kycStatus) filter.kycStatus = raw.kycStatus;
  if (raw.persona) filter.persona = raw.persona;
  if (raw.deletionRequestedOnly) filter.deletionRequestedOnly = true;
  if (raw.hasMobile !== undefined) filter.hasMobile = raw.hasMobile;

  if (raw.createdFrom) filter.createdFrom = londonDayStart(raw.createdFrom);
  if (raw.createdTo) filter.createdToExclusive = londonDayEndExclusive(raw.createdTo);
  if (raw.kycVerifiedFrom) filter.kycVerifiedFrom = londonDayStart(raw.kycVerifiedFrom);
  if (raw.kycVerifiedTo) filter.kycVerifiedToExclusive = londonDayEndExclusive(raw.kycVerifiedTo);
  if (raw.laxAuctions) filter.laxAuctions = raw.laxAuctions;
  if (raw.laxFirstFrom) filter.laxFirstFrom = londonDayStart(raw.laxFirstFrom);
  if (raw.laxFirstTo) filter.laxFirstToExclusive = londonDayEndExclusive(raw.laxFirstTo);
  return filter;
}
