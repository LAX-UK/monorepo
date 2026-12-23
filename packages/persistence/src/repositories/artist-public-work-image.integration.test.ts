import { type Database, createDb } from "@auction/db";
import {
  artistProfile,
  atgAuctionLink,
  atgLotLink,
  legalEntity,
  lot,
  sale,
  user,
} from "@auction/db/schema";
import { describe, expect, it } from "vitest";
import { DrizzleArtistProfileDirectoryReader } from "./drizzle-artist-profile-directory.reader.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

const ids = {
  user: "work-image-seller",
  buyer: "work-image-buyer",
  le: "b7c00000-0000-4000-8000-000000000001",
  endedSale: "b7c00000-0000-4000-8000-000000000010",
  liveSale: "b7c00000-0000-4000-8000-000000000020",
  atgClosedSale: "b7c00000-0000-4000-8000-000000000030",
  atgLiveSale: "b7c00000-0000-4000-8000-000000000040",
} as const;

const artists = {
  upcoming: "b7c00000-0000-4000-8000-0000000000a1",
  sold: "b7c00000-0000-4000-8000-0000000000a2",
  unsoldOnly: "b7c00000-0000-4000-8000-0000000000a3",
  hiddenOnly: "b7c00000-0000-4000-8000-0000000000a4",
  hiddenAndPublic: "b7c00000-0000-4000-8000-0000000000a5",
  atgSold: "b7c00000-0000-4000-8000-0000000000a6",
  atgLive: "b7c00000-0000-4000-8000-0000000000a7",
  atgUnsold: "b7c00000-0000-4000-8000-0000000000a8",
} as const;

const day = (n: number) => new Date(Date.UTC(2026, 9, n, 12));

describe.skipIf(!HAS_DB)("artist work image (integration)", () => {
  it("shows the next lot on sale, else the latest sold lot, else nothing on the home card", async () => {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) throw new Error("DATABASE_URL required");
    const db = createDb(databaseUrl);
    const rollback = new Error("rollback_work_image_test");
    const t = day(1);

    try {
      await db.transaction(async (tx) => {
        await tx.insert(user).values(
          [ids.user, ids.buyer].map((id) => ({
            id,
            name: id,
            email: `${id}@integration.test`,
            emailVerified: true,
            createdAt: t,
            updatedAt: t,
          })),
        );
        await tx.insert(legalEntity).values({
          id: ids.le,
          displayName: "Gallery",
          kind: "organisation",
          subkind: "gallery",
          createdByUserId: ids.user,
          status: "approved",
          createdAt: t,
          updatedAt: t,
        });
        await tx.insert(sale).values([
          {
            id: ids.endedSale,
            title: "Ended",
            status: "ended",
            startTime: day(2),
            endTime: day(10),
            createdByLegalEntityId: ids.le,
          },
          {
            id: ids.liveSale,
            title: "Live",
            status: "active",
            startTime: day(11),
            endTime: day(28),
            createdByLegalEntityId: ids.le,
          },
          {
            id: ids.atgClosedSale,
            title: "ATG closed",
            status: "draft",
            startTime: day(2),
            endTime: day(10),
            createdByLegalEntityId: ids.le,
          },
          {
            id: ids.atgLiveSale,
            title: "ATG live",
            status: "draft",
            startTime: day(11),
            endTime: day(28),
            createdByLegalEntityId: ids.le,
          },
        ]);
        await tx.insert(atgAuctionLink).values([
          {
            saleId: ids.atgClosedSale,
            atgAuctionId: "atg-closed",
            remoteStatus: "closed",
            distribution: "public_marketplace",
          },
          {
            saleId: ids.atgLiveSale,
            atgAuctionId: "atg-live",
            remoteStatus: "published",
            distribution: "public_marketplace",
          },
        ]);
        await tx.insert(artistProfile).values(
          Object.entries(artists).map(([key, id]) => ({
            id,
            displayName: `Artist ${key}`,
            slug: `work-image-${key}`,
            status: "approved" as const,
          })),
        );

        let n = 0;
        const row = (
          artistId: string,
          image: string,
          over: Partial<typeof lot.$inferInsert> & { endTime: Date },
        ) => {
          n += 1;
          return {
            id: `b7c00000-0000-4000-8000-0000000001${String(n).padStart(2, "0")}`,
            saleId: ids.endedSale,
            lotNumber: n,
            title: image,
            artistId,
            images: [image],
            sellerLegalEntityId: ids.le,
            auctionType: "english" as const,
            startingPrice: "100",
            currentPrice: "100",
            startTime: day(2),
            createdAt: day(n),
            ...over,
          };
        };
        const sold = { status: "ended" as const, winnerId: ids.buyer };
        const unsold = { status: "ended" as const, winnerId: null };
        const onSale = { status: "active" as const, saleId: ids.liveSale };
        await tx.insert(lot).values([
          // Upcoming: closes later but was catalogued first; the one closing next must win, over
          // a sold lot that ended more recently.
          row(artists.upcoming, "closes-last.jpg", { ...onSale, endTime: day(28) }),
          row(artists.upcoming, "closes-next.jpg", { ...onSale, endTime: day(20) }),
          row(artists.upcoming, "sold-recent.jpg", { ...sold, endTime: day(10) }),
          // Sold only: the newer sold lot beats the older one, and an unsold lot that ended after
          // both beats neither.
          row(artists.sold, "sold-old.jpg", { ...sold, endTime: day(5) }),
          row(artists.sold, "sold-new.jpg", { ...sold, endTime: day(8) }),
          row(artists.sold, "unsold-newest.jpg", { ...unsold, endTime: day(10) }),
          // Unsold only: no work at all on the home card.
          row(artists.unsoldOnly, "unsold.jpg", { ...unsold, endTime: day(10) }),
          // Never public: a draft lot and a deleted lot give no picture, even when newest, and
          // never beat a public lot's.
          row(artists.hiddenOnly, "draft.jpg", {
            status: "draft" as const,
            saleId: null,
            endTime: day(10),
          }),
          row(artists.hiddenOnly, "deleted.jpg", {
            ...unsold,
            endTime: day(10),
            deletedAt: day(12),
          }),
          row(artists.hiddenAndPublic, "public-old.jpg", { ...unsold, endTime: day(10) }),
          row(artists.hiddenAndPublic, "draft-newer.jpg", {
            status: "draft" as const,
            saleId: null,
            endTime: day(10),
            createdAt: day(20),
          }),
          row(artists.hiddenAndPublic, "deleted-newer.jpg", {
            ...unsold,
            endTime: day(10),
            createdAt: day(21),
            deletedAt: day(22),
          }),
        ]);

        // ATG-run sales keep the buyer on ATG: no winner on the lot, the result is on its ATG link.
        const atgEnded = { status: "ended" as const, winnerId: null, saleId: ids.atgClosedSale };
        const atgRows = [
          row(artists.atgSold, "atg-sold.jpg", { ...atgEnded, endTime: day(10) }),
          row(artists.atgUnsold, "atg-unsold.jpg", { ...atgEnded, endTime: day(10) }),
          row(artists.atgLive, "atg-live.jpg", {
            status: "draft" as const,
            saleId: ids.atgLiveSale,
            endTime: day(28),
          }),
        ];
        await tx.insert(lot).values(atgRows);
        await tx.insert(atgLotLink).values([
          {
            lotId: atgRows[0]?.id as string,
            saleId: ids.atgClosedSale,
            atgLotId: "g1",
            sold: true,
          },
          {
            lotId: atgRows[1]?.id as string,
            saleId: ids.atgClosedSale,
            atgLotId: "g2",
            sold: false,
            status: "2",
          },
          { lotId: atgRows[2]?.id as string, saleId: ids.atgLiveSale, atgLotId: "g3" },
        ]);

        const reader = new DrizzleArtistProfileDirectoryReader(tx as unknown as Database);
        const { rows } = await reader.listPublicDirectory({ limit: 200, offset: 0, q: "Artist " });
        const byId = new Map(rows.map((r) => [r.id, r]));
        const featured = (id: string) => byId.get(id)?.featuredWorkImageUrl;

        expect(featured(artists.upcoming)).toBe("closes-next.jpg");
        expect(featured(artists.sold)).toBe("sold-new.jpg");
        expect(featured(artists.unsoldOnly)).toBeNull();
        expect(featured(artists.atgSold)).toBe("atg-sold.jpg");
        expect(featured(artists.atgLive)).toBe("atg-live.jpg");
        expect(featured(artists.atgUnsold)).toBeNull();

        // The /artists directory keeps its own fallback: an unsold lot still gives a card image.
        expect(byId.get(artists.unsoldOnly)?.workImageUrl).toBe("unsold.jpg");

        // The artist page reads the same rule for one artist: on sale first, then the newest
        // public lot; draft and deleted lots never give a picture.
        expect(await reader.findWorkImageUrl(artists.upcoming)).toBe("closes-next.jpg");
        expect(await reader.findWorkImageUrl(artists.sold)).toBe("unsold-newest.jpg");
        expect(await reader.findWorkImageUrl(artists.hiddenOnly)).toBeNull();
        expect(await reader.findWorkImageUrl(artists.hiddenAndPublic)).toBe("public-old.jpg");
        for (const id of Object.values(artists)) {
          expect(await reader.findWorkImageUrl(id)).toBe(byId.get(id)?.workImageUrl ?? null);
        }
        throw rollback;
      });
    } catch (err) {
      if (err !== rollback) throw err;
    }
  });
});
