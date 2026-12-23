import { ArtworkOfferLock } from "@auction/artwork-register-contracts";
import type { Database } from "@auction/db";
import type { PlatformCatalogLegalEntityIdProvider } from "@auction/persistence/interfaces";
import {
  DrizzleArtworkRegisterRepository,
  DrizzleAuctionOfferReader,
  DrizzleBidPublishSettings,
  DrizzleCategoryRepository,
  DrizzleLotRegisterLinkReader,
  DrizzleUnlinkedOriginalsReader,
} from "@auction/persistence/repositories";
import type { Env } from "../env.js";
import { createArtListingGateway } from "../infrastructure/http-art-listing.gateway.js";
import {
  type ArtistMatcher,
  AuctionDraftLotService,
  type DraftLotCreator,
} from "../services/inventory/auction-draft-lot.service.js";
import type { InventoryMoveServices } from "../services/inventory/inventory-move-services.js";
import {
  type DraftLotEditor,
  LotCatalogueService,
} from "../services/inventory/lot-catalogue.service.js";
import { ReturnLotToLaxArtService } from "../services/inventory/return-lot-to-lax-art.service.js";
import { UnlinkedOriginalsService } from "../services/inventory/unlinked-originals.service.js";

/** Composes LAX Bid's two halves of moving an original between lax.art and auction. */
export function createInventoryMoveServices(input: {
  db: Database;
  env: Pick<
    Env,
    "SHOP_API_INTERNAL_URL" | "INVENTORY_MACHINE_CLIENT_ID" | "INVENTORY_MACHINE_CLIENT_SECRET"
  >;
  lots: DraftLotCreator & DraftLotEditor;
  artists: ArtistMatcher;
  resolveHouseSellerLegalEntityId: PlatformCatalogLegalEntityIdProvider;
}): InventoryMoveServices {
  const { db } = input;
  const register = new DrizzleArtworkRegisterRepository(db);
  return {
    draftLots: new AuctionDraftLotService({
      offers: new DrizzleAuctionOfferReader(db),
      register,
      lots: input.lots,
      artists: input.artists,
      // A Bid item's category slug from LAX's category map (zoho-catalogue-master 5).
      categories: {
        idForSlug: async (slug) => {
          const found = await new DrizzleCategoryRepository(db).findBySlug(slug);
          return found && !found.archived ? found.id : null;
        },
      },
      resolveHouseSellerLegalEntityId: input.resolveHouseSellerLegalEntityId,
    }),
    lotCatalogue: new LotCatalogueService({
      offers: new DrizzleAuctionOfferReader(db),
      lots: input.lots,
    }),
    returnToLaxArt: new ReturnLotToLaxArtService({
      links: new DrizzleLotRegisterLinkReader(db),
      register,
      lock: new ArtworkOfferLock(register),
      shop: createArtListingGateway(input.env),
      history: register,
    }),
    unlinkedOriginals: new UnlinkedOriginalsService({
      originals: new DrizzleUnlinkedOriginalsReader(db),
      settings: new DrizzleBidPublishSettings(db),
    }),
  };
}
