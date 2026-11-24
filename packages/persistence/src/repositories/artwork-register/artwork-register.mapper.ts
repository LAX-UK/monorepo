import {
  type ArtworkRegisterEntry,
  EMPTY_BID_ITEM_DETAILS,
  type OfferRef,
  type RegisterFieldValues,
  UNKNOWN_MAKER,
  type ZohoOwnedField,
} from "@auction/artwork-register-contracts";
import type {
  artworkRegister,
  artworkRegisterConflict,
  artworkRegisterEvent,
} from "@auction/db/schema";
import type { RegisterConflict, RegisterEvent } from "../../interfaces/artwork-register.js";

type RegisterRow = typeof artworkRegister.$inferSelect;
type RegisterColumns = Partial<typeof artworkRegister.$inferInsert>;

export function toEntry(row: RegisterRow): ArtworkRegisterEntry {
  const ref: OfferRef | null =
    row.offerRefKind && row.offerRefId ? { kind: row.offerRefKind, id: row.offerRefId } : null;
  return {
    id: row.id,
    zohoProductId: row.zohoProductId,
    stockCode: row.stockCode,
    kind: row.kind,
    sourceOriginalId: row.sourceOriginalId,
    title: row.title,
    artist: { zohoArtistId: row.artistZohoId, name: row.artistName, code: row.artistCode },
    medium: row.medium,
    dimensions: row.dimensions,
    year: row.year,
    imageRefs: row.imageRefs,
    catalogueStatus: row.catalogueStatus,
    zohoPrice: row.zohoPrice,
    offer: { state: row.offerState, ref },
    bidItem:
      row.kind === "object" && row.itemType !== "artwork"
        ? {
            itemType: row.itemType,
            // The register's artist is the maker for a Bid item (`bidItemArtist`).
            maker: row.artistName === UNKNOWN_MAKER ? null : row.artistName,
            details: row.categoryDetails ?? EMPTY_BID_ITEM_DETAILS,
            proposedConsignor: row.proposedConsignor ?? null,
            restrictedMaterial: row.restrictedMaterial,
            restrictedMaterialCleared: row.restrictedMaterialCleared,
          }
        : null,
    zohoModifiedAt: row.zohoModifiedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    version: row.version,
  };
}

/** Maps each Zoho-owned field to the columns that hold it, so a new field is one more entry. */
const ZOHO_FIELD_COLUMNS: {
  [F in ZohoOwnedField]: (value: RegisterFieldValues[F]) => RegisterColumns;
} = {
  title: (title) => ({ title }),
  artist: (artist) => ({
    artistZohoId: artist.zohoArtistId,
    artistName: artist.name,
    artistCode: artist.code,
  }),
  medium: (medium) => ({ medium }),
  dimensions: (dimensions) => ({ dimensions }),
  year: (year) => ({ year }),
  imageRefs: (imageRefs) => ({ imageRefs }),
  catalogueStatus: (catalogueStatus) => ({ catalogueStatus }),
  zohoPrice: (zohoPrice) => ({ zohoPrice }),
  itemType: (itemType) => ({ itemType }),
  bidDetails: (categoryDetails) => ({ categoryDetails }),
  restrictedMaterial: (restrictedMaterial) => ({ restrictedMaterial }),
  proposedConsignor: (proposedConsignor) => ({ proposedConsignor }),
};

export function columnsForZohoFields(
  apply: Partial<Pick<RegisterFieldValues, ZohoOwnedField>>,
): RegisterColumns {
  let columns: RegisterColumns = {};
  for (const field of Object.keys(apply) as ZohoOwnedField[]) {
    const value = apply[field];
    if (value === undefined) continue;
    const toColumns = ZOHO_FIELD_COLUMNS[field] as (v: unknown) => RegisterColumns;
    columns = { ...columns, ...toColumns(value) };
  }
  return columns;
}

export function toEvent(row: typeof artworkRegisterEvent.$inferSelect): RegisterEvent {
  return { ...row };
}

export function toConflict(row: typeof artworkRegisterConflict.$inferSelect): RegisterConflict {
  return { ...row };
}
