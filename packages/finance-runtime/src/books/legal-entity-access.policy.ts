import { LEGAL_ENTITIES, type LegalEntity } from "@auction/accounting-domain";
import { BID_ADMIN_COMPANIES } from "@auction/types";

export type { LegalEntity };

/** The staff apps that show accounting. Each one is served by its own backend. */
export const STAFF_SURFACES = ["bid_admin", "lax_admin"] as const;
export type StaffSurface = (typeof STAFF_SURFACES)[number];

/**
 * Which companies a staff surface may see. The surface (the backend that authenticated the
 * caller) fixes the set; a person's roles only decide whether they may read or act within it, so
 * holding every role never widens it.
 */
export interface ILegalEntityAccessPolicy {
  entitiesFor(surface: StaffSurface): readonly LegalEntity[];
}

const ENTITIES_BY_SURFACE: Readonly<Record<StaffSurface, readonly LegalEntity[]>> = {
  bid_admin: BID_ADMIN_COMPANIES,
  lax_admin: ["london_art_exchange"],
};

/** One company per surface: Bid admin is London Auction Xchange, LAX Admin is London Art Exchange. */
export class SurfaceLegalEntityAccessPolicy implements ILegalEntityAccessPolicy {
  entitiesFor(surface: StaffSurface): readonly LegalEntity[] {
    return ENTITIES_BY_SURFACE[surface];
  }
}

/** Every company that exists: for the one capability that spans both (managing Books connections). */
export const ALL_LEGAL_ENTITIES: readonly LegalEntity[] = LEGAL_ENTITIES;

/** Whether `entity` is one the surface may see. */
export function mayAccess(
  policy: ILegalEntityAccessPolicy,
  surface: StaffSurface,
  entity: LegalEntity,
): boolean {
  return policy.entitiesFor(surface).includes(entity);
}
