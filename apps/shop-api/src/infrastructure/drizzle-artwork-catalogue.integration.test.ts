import { createDbFromPool } from "@auction/db";
import { applyApplicationRoleGrants } from "@auction/db/migrate-roles";
import {
  shopArtwork,
  shopArtworkCategory,
  shopArtworkImage,
  shopCategory,
  shopEdition,
  shopMediaAsset,
} from "@auction/db/schema";
import { CATALOGUE_ORIENTATION_KEYS, catalogueOrientationFor } from "@auction/shop-domain";
import { and, eq, inArray } from "drizzle-orm";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPublishedArtworkImportWriter } from "../test-support/shop-fixtures.js";
import { createDrizzleArtworkCatalogueRepository } from "./drizzle-artwork-catalogue.repository.js";
import { createDrizzleSaleAuthorityWriter } from "./drizzle-sale-authority.writer.js";

const ownerUrl = process.env.MIGRATION_TEST_DATABASE_URL;
const shopUrl = process.env.DATABASE_URL_SHOP;

describe.skipIf(!ownerUrl || !shopUrl)("drizzle artwork catalogue", () => {
  let ownerPool: pg.Pool;
  let shopPool: pg.Pool;

  beforeAll(async () => {
    ownerPool = new pg.Pool({ connectionString: ownerUrl });
    shopPool = new pg.Pool({ connectionString: shopUrl });
    if (!ownerUrl) throw new Error("MIGRATION_TEST_DATABASE_URL is required");
    await applyApplicationRoleGrants(ownerUrl);
  });

  afterAll(async () => {
    await ownerPool.end();
    await shopPool.end();
  });

  it("filters by category and paginates equal timestamps without skipping rows", async () => {
    const db = createDbFromPool(shopPool);
    const writer = createPublishedArtworkImportWriter(db);
    const repository = createDrizzleArtworkCatalogueRepository(db);
    const suffix = `${Date.now()}-${crypto.randomUUID()}`;
    const categorySlug = `integration-category-${suffix}`;
    const first = await writer.importArtwork({
      importKey: `integration:catalogue:${suffix}:first`,
      slug: `integration-catalogue-${suffix}-first`,
      title: "First catalogue artwork",
      description: null,
      primaryImageUrl: null,
      artistSlug: `integration-catalogue-artist-${suffix}`,
      artistDisplayName: "Catalogue Artist",
      eligibleForEditionAllocation: false,
    });
    const second = await writer.importArtwork({
      importKey: `integration:catalogue:${suffix}:second`,
      slug: `integration-catalogue-${suffix}-second`,
      title: "Second catalogue artwork",
      description: null,
      primaryImageUrl: null,
      artistSlug: `integration-catalogue-artist-${suffix}`,
      artistDisplayName: "Catalogue Artist",
      eligibleForEditionAllocation: false,
    });
    const [category] = await db
      .insert(shopCategory)
      .values({ slug: categorySlug, label: "Integration category" })
      .returning({ id: shopCategory.id });
    if (!category) throw new Error("Failed to create integration category");

    await db.insert(shopArtworkCategory).values([
      { artworkId: first.artworkId, categoryId: category.id },
      { artworkId: second.artworkId, categoryId: category.id },
    ]);
    const sharedCreatedAt = new Date("2026-09-15T12:00:00.000Z");
    await db
      .update(shopArtwork)
      .set({ createdAt: sharedCreatedAt })
      .where(inArray(shopArtwork.id, [first.artworkId, second.artworkId]));

    const pageOne = await repository.listPublicArtworks({
      limit: 1,
      filter: { categorySlug, artworkType: "all", sort: "newest" },
    });
    if (!pageOne.nextCursor) throw new Error("Expected a second catalogue page");
    const pageTwo = await repository.listPublicArtworks({
      limit: 1,
      cursor: pageOne.nextCursor,
      filter: { categorySlug, artworkType: "all", sort: "newest" },
    });

    expect(pageOne.items).toHaveLength(1);
    expect(pageOne.nextCursor).toBeTruthy();
    expect(pageTwo.items).toHaveLength(1);
    expect(pageTwo.items[0]?.slug).not.toBe(pageOne.items[0]?.slug);

    await db.delete(shopArtworkCategory).where(eq(shopArtworkCategory.categoryId, category.id));
    await db.delete(shopCategory).where(eq(shopCategory.id, category.id));
  });

  it("filters by availability and counts each filter group without its own filter", async () => {
    const db = createDbFromPool(shopPool);
    const writer = createPublishedArtworkImportWriter(db);
    const repository = createDrizzleArtworkCatalogueRepository(db);
    const suffix = `${Date.now()}-${crypto.randomUUID()}`;
    const edition = async (key: string, artist: string) => ({
      slug: `integration-facets-${suffix}-${key}`,
      ...(await writer.importArtwork({
        importKey: `integration:facets:${suffix}:${key}`,
        slug: `integration-facets-${suffix}-${key}`,
        title: `Facet ${key}`,
        description: null,
        primaryImageUrl: null,
        artistSlug: `integration-facets-${artist}-${suffix}`,
        artistDisplayName: `Facet ${artist}`,
        eligibleForEditionAllocation: true,
        printPricePence: 5_000,
      })),
    });
    const onSale = await edition("on-sale", "ann");
    const soldOut = await edition("sold-out", "ann");
    const other = await edition("other", "bea");
    // Authorise one copy of the first edition; the others have nothing for sale.
    const [laxEdition] = await db
      .select({ ownerPartyId: shopEdition.ownerPartyId })
      .from(shopEdition)
      .where(and(eq(shopEdition.artworkId, onSale.artworkId), eq(shopEdition.allocation, "lax")))
      .limit(1);
    if (!laxEdition?.ownerPartyId) throw new Error("fixture edition missing");
    await createDrizzleSaleAuthorityWriter(db, "off").grantSaleAuthority({
      artworkId: onSale.artworkId,
      ownerPartyId: laxEdition.ownerPartyId,
      authorisedCount: 1,
      evidenceNote: "facet fixture",
      recordedBySubjectId: "integration-staff",
    });
    const [category] = await db
      .insert(shopCategory)
      .values({ slug: `integration-facets-${suffix}`, label: "Facet category" })
      .returning({ id: shopCategory.id });
    if (!category) throw new Error("category missing");
    await db.insert(shopArtworkCategory).values([
      { artworkId: onSale.artworkId, categoryId: category.id },
      { artworkId: soldOut.artworkId, categoryId: category.id },
    ]);
    const q = `integration-facets-${suffix}`;

    const available = await repository.listPublicArtworks({
      limit: 10,
      filter: { q, availability: "available", artworkType: "edition", sort: "newest" },
    });
    expect(available.items.map((item) => item.slug)).toEqual([onSale.slug]);
    const gone = await repository.listPublicArtworks({
      limit: 10,
      filter: { q, availability: "sold_out", artworkType: "edition", sort: "newest" },
    });
    expect(gone.items.map((item) => item.slug).sort()).toEqual([other.slug, soldOut.slug].sort());

    const facets = await repository.countFacets({
      q,
      availability: "available",
      artistSlugs: [`integration-facets-ann-${suffix}`],
      artworkType: "edition",
      sort: "newest",
    });
    // Availability ignores its own filter but keeps the artist one.
    expect(facets.availability).toEqual({ available: 1, soldOut: 1 });
    // Artists ignore the artist filter but keep availability.
    expect(facets.artists).toEqual([
      { slug: `integration-facets-ann-${suffix}`, name: "Facet ann", count: 1 },
    ]);
    expect(facets.categories).toEqual([
      { slug: `integration-facets-${suffix}`, label: "Facet category", count: 1 },
    ]);

    await db.delete(shopArtworkCategory).where(eq(shopArtworkCategory.categoryId, category.id));
    await db.delete(shopCategory).where(eq(shopCategory.id, category.id));
  });

  it("filters by size and technique and counts the price, size and technique bands", async () => {
    const db = createDbFromPool(shopPool);
    const writer = createPublishedArtworkImportWriter(db);
    const repository = createDrizzleArtworkCatalogueRepository(db);
    const suffix = `${Date.now()}-${crypto.randomUUID()}`;
    const q = `integration-bands-${suffix}`;
    const edition = async (
      key: string,
      fields: {
        pricePence: number;
        heightCm: string | null;
        widthCm: string | null;
        medium: string;
      },
    ) => {
      const imported = await writer.importArtwork({
        importKey: `integration:bands:${suffix}:${key}`,
        slug: `${q}-${key}`,
        title: `Band ${key}`,
        description: null,
        primaryImageUrl: null,
        artistSlug: `integration-bands-artist-${suffix}`,
        artistDisplayName: "Band artist",
        eligibleForEditionAllocation: true,
        printPricePence: fields.pricePence,
      });
      await db
        .update(shopArtwork)
        .set({ heightCm: fields.heightCm, widthCm: fields.widthCm, medium: fields.medium })
        .where(eq(shopArtwork.id, imported.artworkId));
      return `${q}-${key}`;
    };
    const small = await edition("small", {
      pricePence: 4_500,
      heightCm: "42",
      widthCm: "29.7",
      medium: "Screenprint",
    });
    const medium = await edition("medium", {
      pricePence: 9_500,
      heightCm: "50",
      widthCm: "40",
      medium: " Screenprint ",
    });
    await edition("large", {
      pricePence: 12_000,
      heightCm: "70",
      widthCm: "100",
      medium: "Giclée",
    });
    await edition("unsized", {
      pricePence: 30_000,
      heightCm: null,
      widthCm: null,
      medium: "Giclée",
    });
    const base = { q, artworkType: "edition" as const, sort: "newest" as const };

    const mediumOnly = await repository.listPublicArtworks({
      limit: 10,
      filter: { ...base, sizeBand: "medium" },
    });
    expect(mediumOnly.items.map((item) => item.slug)).toEqual([medium]);
    const screenprints = await repository.listPublicArtworks({
      limit: 10,
      filter: { ...base, technique: "screenprint" },
    });
    expect(screenprints.items.map((item) => item.slug).sort()).toEqual([medium, small].sort());

    const facets = await repository.countFacets({ ...base, technique: "Screenprint" });
    // Price and size keep the technique filter; techniques ignore their own.
    expect(facets.priceBands).toEqual([
      { key: "under-50", count: 1 },
      { key: "50-100", count: 1 },
      { key: "100-300", count: 0 },
      { key: "300-plus", count: 0 },
    ]);
    expect(facets.sizes).toEqual([
      { key: "small", count: 1 },
      { key: "medium", count: 1 },
      { key: "large", count: 0 },
    ]);
    expect(facets.techniques).toEqual([
      { value: "Giclée", count: 2 },
      { value: "Screenprint", count: 2 },
    ]);
  });

  it("filters by orientation and framing and counts both groups as the domain rules say", async () => {
    const db = createDbFromPool(shopPool);
    const writer = createPublishedArtworkImportWriter(db);
    const repository = createDrizzleArtworkCatalogueRepository(db);
    const suffix = `${Date.now()}-${crypto.randomUUID()}`;
    const q = `integration-shape-${suffix}`;
    const edition = async (key: string, heightCm: string | null, widthCm: string | null) => {
      const imported = await writer.importArtwork({
        importKey: `integration:shape:${suffix}:${key}`,
        slug: `${q}-${key}`,
        title: `Shape ${key}`,
        description: null,
        primaryImageUrl: null,
        artistSlug: `integration-shape-artist-${suffix}`,
        artistDisplayName: "Shape artist",
        eligibleForEditionAllocation: true,
        printPricePence: 9_000,
      });
      await db
        .update(shopArtwork)
        .set({ heightCm, widthCm })
        .where(eq(shopArtwork.id, imported.artworkId));
      return { id: imported.artworkId, slug: `${q}-${key}` };
    };
    /** A framing option with real prices (the database keeps placeholders off active ones). */
    const option = async (status: "active" | "paused") => {
      const inserted = await ownerPool.query<{ id: string }>(
        `insert into shop_framing_option
           (code, name, frame, mount, glazing, hanging, lead_time_min_days, lead_time_max_days, status, sort_order)
         values ($1, 'Shape test frame', 'black_wood', 'window_conservation', 'uv_acrylic', 'd_rings_cord', 5, 10, 'draft', 990)
         returning id`,
        [`shape-${suffix}-${crypto.randomUUID()}`],
      );
      const id = inserted.rows[0]?.id;
      if (!id) throw new Error("Failed to create a framing option");
      await ownerPool.query(
        `insert into shop_framing_option_price (option_id, band, price_pence, is_placeholder)
         values ($1, 'up_to_40x50', 9000, false), ($1, 'up_to_60x80', 12000, false), ($1, 'up_to_80x100', 15000, false)`,
        [id],
      );
      await ownerPool.query("update shop_framing_option set status = $2 where id = $1", [
        id,
        status,
      ]);
      return id;
    };
    const setFraming = async (
      artworkId: string,
      mode: "unframed_or_framed" | "framed_only" | "framed_by_artist",
      offers: string[] = [],
    ) => {
      await ownerPool.query(
        "insert into shop_edition_framing (artwork_id, mode, framed_by_artist) values ($1, $2, $3)",
        [artworkId, mode, mode === "framed_by_artist" ? "Black ash frame" : null],
      );
      for (const optionId of offers) {
        await ownerPool.query(
          "insert into shop_framing_edition_offer (option_id, artwork_id) values ($1, $2)",
          [optionId, artworkId],
        );
      }
    };

    const active = await option("active");
    const paused = await option("paused");

    // Portrait, no framing row: unframed only.
    const tall = await edition("tall", "70", "50");
    // Landscape, framing to choose with an active option: framed and unframed.
    const wide = await edition("wide", "50", "70");
    await setFraming(wide.id, "unframed_or_framed", [active]);
    // Square within 5 %, framed by the artist: framed only.
    const square = await edition("square", "52", "50");
    await setFraming(square.id, "framed_by_artist");
    // Exactly 5 % taller stays square; framed only with an active option: framed.
    const bound = await edition("bound", "105", "100");
    await setFraming(bound.id, "framed_only", [active]);
    // Unsized; framing to choose with only a paused option: unframed only.
    const unsized = await edition("unsized", null, "40");
    await setFraming(unsized.id, "unframed_or_framed", [paused]);
    // Portrait; framed only with no option buyers can see: in neither framing group.
    const stranded = await edition("stranded", "60", "40");
    await setFraming(stranded.id, "framed_only", [paused]);

    const base = { q, artworkType: "edition" as const, sort: "newest" as const };
    const slugs = async (filter: Record<string, string>) =>
      (await repository.listPublicArtworks({ limit: 20, filter: { ...base, ...filter } })).items
        .map((item) => item.slug)
        .sort();

    expect(await slugs({ orientation: "portrait" })).toEqual([stranded.slug, tall.slug].sort());
    expect(await slugs({ orientation: "landscape" })).toEqual([wide.slug]);
    expect(await slugs({ orientation: "square" })).toEqual([bound.slug, square.slug].sort());
    expect(await slugs({ framing: "framed" })).toEqual([bound.slug, square.slug, wide.slug].sort());
    expect(await slugs({ framing: "unframed" })).toEqual(
      [tall.slug, unsized.slug, wide.slug].sort(),
    );
    expect(await slugs({ orientation: "landscape", framing: "unframed" })).toEqual([wide.slug]);

    const facets = await repository.countFacets({ ...base, framing: "framed" });
    // Orientation keeps the framing filter; framing ignores its own.
    expect(facets.orientations).toEqual([
      { key: "portrait", count: 0 },
      { key: "landscape", count: 1 },
      { key: "square", count: 2 },
    ]);
    expect(facets.framing).toEqual([
      { key: "framed", count: 3 },
      { key: "unframed", count: 3 },
    ]);
    expect((await repository.countFacets({ ...base, orientation: "portrait" })).framing).toEqual([
      { key: "framed", count: 0 },
      { key: "unframed", count: 1 },
    ]);
  });

  it("orients works in SQL exactly as the domain does, at and around the 5 % bound", async () => {
    const db = createDbFromPool(shopPool);
    const writer = createPublishedArtworkImportWriter(db);
    const repository = createDrizzleArtworkCatalogueRepository(db);
    const suffix = `${Date.now()}-${crypto.randomUUID()}`;
    const q = `integration-orient-${suffix}`;
    const sizes: Array<[string, string]> = [
      ["105", "100"],
      ["105.01", "100"],
      ["100", "105"],
      ["100", "105.01"],
      ["31.5", "30"],
      ["31.51", "30"],
      ["29.7", "42"],
      ["42", "29.7"],
      ["0.01", "0.01"],
      ["999.99", "952.37"],
    ];
    const expected = new Map<string, string | null>();
    for (const [index, [heightCm, widthCm]] of sizes.entries()) {
      const imported = await writer.importArtwork({
        importKey: `integration:orient:${suffix}:${index}`,
        slug: `${q}-${index}`,
        title: `Orient ${index}`,
        description: null,
        primaryImageUrl: null,
        artistSlug: `integration-orient-artist-${suffix}`,
        artistDisplayName: "Orient artist",
        eligibleForEditionAllocation: true,
        printPricePence: 9_000,
      });
      await db
        .update(shopArtwork)
        .set({ heightCm, widthCm })
        .where(eq(shopArtwork.id, imported.artworkId));
      expected.set(
        `${q}-${index}`,
        catalogueOrientationFor({ heightCm: Number(heightCm), widthCm: Number(widthCm) }),
      );
    }
    const base = { q, artworkType: "edition" as const, sort: "newest" as const };
    for (const orientation of CATALOGUE_ORIENTATION_KEYS) {
      const listed = await repository.listPublicArtworks({
        limit: 20,
        filter: { ...base, orientation },
      });
      const want = [...expected].filter(([, value]) => value === orientation).map(([slug]) => slug);
      expect(listed.items.map((item) => item.slug).sort()).toEqual(want.sort());
    }
  });

  it("filters artworks by artist display name text search", async () => {
    const db = createDbFromPool(shopPool);
    const writer = createPublishedArtworkImportWriter(db);
    const repository = createDrizzleArtworkCatalogueRepository(db);
    const suffix = `${Date.now()}-${crypto.randomUUID()}`;
    const uniqueArtist = `Unique Search Artist ${suffix}`;
    await writer.importArtwork({
      importKey: `integration:search:${suffix}`,
      slug: `integration-search-${suffix}`,
      title: "Search target artwork",
      description: null,
      primaryImageUrl: null,
      artistSlug: `integration-search-artist-${suffix}`,
      artistDisplayName: uniqueArtist,
      eligibleForEditionAllocation: false,
    });

    const result = await repository.listPublicArtworks({
      limit: 10,
      filter: { q: uniqueArtist, artworkType: "all", sort: "newest" },
    });

    expect(result.items.some((item) => item.slug === `integration-search-${suffix}`)).toBe(true);
  });

  it("matches any of several artists and object types", async () => {
    const db = createDbFromPool(shopPool);
    const ownerDb = createDbFromPool(ownerPool);
    const writer = createPublishedArtworkImportWriter(db);
    const repository = createDrizzleArtworkCatalogueRepository(db);
    const suffix = `${Date.now()}-${crypto.randomUUID()}`;
    const seeded = [
      { artist: "a", objectType: "painting" as const },
      { artist: "b", objectType: "print" as const },
      { artist: "c", objectType: "sculpture" as const },
    ];
    const ids: string[] = [];
    for (const [index, row] of seeded.entries()) {
      const created = await writer.importArtwork({
        importKey: `integration:multi:${suffix}:${index}`,
        slug: `integration-multi-${suffix}-${index}`,
        title: `Multi artwork ${index}`,
        description: null,
        primaryImageUrl: null,
        artistSlug: `integration-multi-${row.artist}-${suffix}`,
        artistDisplayName: `Multi Artist ${row.artist}`,
        eligibleForEditionAllocation: false,
      });
      ids.push(created.artworkId);
      await ownerDb
        .update(shopArtwork)
        .set({ objectType: row.objectType })
        .where(eq(shopArtwork.id, created.artworkId));
    }

    try {
      const result = await repository.listPublicArtworks({
        limit: 10,
        filter: {
          artistSlugs: seeded.map((row) => `integration-multi-${row.artist}-${suffix}`),
          objectTypes: ["painting", "print"],
          artworkType: "all",
          sort: "newest",
        },
      });
      expect(result.items.map((item) => item.slug).sort()).toEqual([
        `integration-multi-${suffix}-0`,
        `integration-multi-${suffix}-1`,
      ]);
    } finally {
      await ownerDb.delete(shopArtwork).where(inArray(shopArtwork.id, ids));
    }
  });

  it("lists available works as for sale plus price on request, excluding sold", async () => {
    const db = createDbFromPool(shopPool);
    const writer = createPublishedArtworkImportWriter(db);
    const repository = createDrizzleArtworkCatalogueRepository(db);
    const suffix = `${Date.now()}-${crypto.randomUUID()}`;
    const artist = `Availability Artist ${suffix}`;
    const states = ["for_sale", "price_on_application", "sold"] as const;
    for (const state of states) {
      const { artworkId } = await writer.importArtwork({
        importKey: `integration:available:${suffix}:${state}`,
        slug: `integration-available-${suffix}-${state}`,
        title: `Availability ${state}`,
        description: null,
        primaryImageUrl: null,
        artistSlug: `integration-available-artist-${suffix}`,
        artistDisplayName: artist,
        eligibleForEditionAllocation: false,
      });
      await db.update(shopArtwork).set({ saleState: state }).where(eq(shopArtwork.id, artworkId));
    }

    const result = await repository.listPublicArtworks({
      limit: 10,
      filter: { q: artist, saleState: "available", artworkType: "all", sort: "titleAsc" },
    });

    expect(result.items.map((item) => item.saleState)).toEqual([
      "for_sale",
      "price_on_application",
    ]);
    expect(result.totalCount).toBe(2);
  });

  it("aggregates object type facets per sales channel with the newest cover", async () => {
    const db = createDbFromPool(shopPool);
    const ownerDb = createDbFromPool(ownerPool);
    const writer = createPublishedArtworkImportWriter(db);
    const repository = createDrizzleArtworkCatalogueRepository(db, {
      resolveMediaUrl: (value) => (value ? `https://cdn.test/${value}` : null),
    });
    const suffix = `${Date.now()}-${crypto.randomUUID()}`;
    const sculptureCount = async (salesChannel: "shop" | "art") =>
      (await repository.listObjectTypeFacets({ salesChannel })).find(
        (facet) => facet.objectType === "sculpture",
      )?.artworkCount ?? 0;
    const beforeArt = await sculptureCount("art");
    const beforeShop = await sculptureCount("shop");

    // The image-less row is newest overall and must be skipped when picking the cover.
    const rows = [
      { image: null, createdAt: "2099-06-01T00:00:00.000Z" },
      { image: "older.webp", createdAt: "2099-01-01T00:00:00.000Z" },
      { image: "newest.webp", createdAt: "2099-02-01T00:00:00.000Z" },
    ];
    const ids: string[] = [];
    for (const [index, { image, createdAt }] of rows.entries()) {
      const created = await writer.importArtwork({
        importKey: `integration:facets:${suffix}:${index}`,
        slug: `integration-facets-${suffix}-${index}`,
        title: `Facet artwork ${index}`,
        description: null,
        primaryImageUrl: image,
        artistSlug: `integration-facets-artist-${suffix}`,
        artistDisplayName: "Facet Artist",
        eligibleForEditionAllocation: false,
      });
      ids.push(created.artworkId);
      await ownerDb
        .update(shopArtwork)
        .set({ salesChannel: "art", objectType: "sculpture", createdAt: new Date(createdAt) })
        .where(eq(shopArtwork.id, created.artworkId));
    }

    try {
      const facets = await repository.listObjectTypeFacets({ salesChannel: "art" });
      const sculpture = facets.find((facet) => facet.objectType === "sculpture");
      expect(sculpture?.artworkCount).toBe(beforeArt + 3);
      expect(sculpture?.coverImageUrl).toBe("https://cdn.test/newest.webp");
      expect(await sculptureCount("shop")).toBe(beforeShop);
    } finally {
      await ownerDb.delete(shopArtwork).where(inArray(shopArtwork.id, ids));
    }
  });

  it("hides drafts and archived artworks from the storefront", async () => {
    const db = createDbFromPool(shopPool);
    const writer = createPublishedArtworkImportWriter(db);
    const repository = createDrizzleArtworkCatalogueRepository(db);
    const suffix = `${Date.now()}-${crypto.randomUUID()}`;
    const artist = `Visibility Artist ${suffix}`;
    const slugs = {
      live: `integration-visibility-${suffix}-live`,
      draft: `integration-visibility-${suffix}-draft`,
      archived: `integration-visibility-${suffix}-archived`,
    };
    const base = (key: keyof typeof slugs) => ({
      importKey: `integration:visibility:${suffix}:${key}`,
      slug: slugs[key],
      title: `Visibility ${key}`,
      description: null,
      primaryImageUrl: null,
      artistSlug: `integration-visibility-artist-${suffix}`,
      artistDisplayName: artist,
      eligibleForEditionAllocation: false,
    });
    await writer.importArtwork(base("live"));
    await writer.importArtwork({ ...base("draft"), publishOnCreate: false });
    const archived = await writer.importArtwork(base("archived"));
    await db
      .update(shopArtwork)
      .set({ archivedAt: new Date(), publishedAt: null })
      .where(eq(shopArtwork.id, archived.artworkId));

    const result = await repository.listPublicArtworks({
      limit: 10,
      filter: { q: artist, artworkType: "all", sort: "titleAsc" },
    });
    expect(result.items.map((item) => item.slug)).toEqual([slugs.live]);
    expect(result.totalCount).toBe(1);
    expect(await repository.getPublicArtworkBySlug(slugs.live)).not.toBeNull();
    expect(await repository.getPublicArtworkBySlug(slugs.draft)).toBeNull();
    expect(await repository.getPublicArtworkBySlug(slugs.archived)).toBeNull();
  });

  it("lists originals only on lax art and editions only in Shop", async () => {
    const db = createDbFromPool(shopPool);
    const ownerDb = createDbFromPool(ownerPool);
    const writer = createPublishedArtworkImportWriter(db);
    const repository = createDrizzleArtworkCatalogueRepository(db);
    const suffix = `${Date.now()}-${crypto.randomUUID()}`;
    const artist = `Channel Artist ${suffix}`;
    const works = {
      unique: { rarity: "unique", edition: false },
      unrecorded: { rarity: null, edition: false },
      editioned: { rarity: "limited_edition", edition: false },
      run: { rarity: "limited_edition", edition: true },
    } as const;
    for (const [key, { rarity, edition }] of Object.entries(works)) {
      const created = await writer.importArtwork({
        importKey: `integration:channel:${suffix}:${key}`,
        slug: `integration-channel-${suffix}-${key}`,
        title: `Channel ${key}`,
        description: null,
        primaryImageUrl: null,
        artistSlug: `integration-channel-artist-${suffix}`,
        artistDisplayName: artist,
        eligibleForEditionAllocation: edition,
        ...(edition ? { printPricePence: 5_000 } : {}),
      });
      await ownerDb
        .update(shopArtwork)
        .set({ salesChannel: edition ? "shop" : "art", rarity, objectType: "photography" })
        .where(eq(shopArtwork.id, created.artworkId));
    }
    const slugsOn = async (salesChannel: "shop" | "art") =>
      (
        await repository.listPublicArtworks({
          limit: 10,
          filter: { q: artist, salesChannel, artworkType: "all", sort: "titleAsc" },
        })
      ).items.map((item) => item.slug);

    // Fixtures stay: the run has editions, and the search term is unique to this test.
    expect(await slugsOn("art")).toEqual([
      `integration-channel-${suffix}-unique`,
      `integration-channel-${suffix}-unrecorded`,
    ]);
    expect(await slugsOn("shop")).toEqual([`integration-channel-${suffix}-run`]);
    const facets = await repository.countFacets({
      q: artist,
      salesChannel: "art",
      artworkType: "all",
      sort: "newest",
    });
    expect(facets.availability.available + facets.availability.soldOut).toBe(2);
  });

  it("fills a card's preview and colour from the primary picture, or the cover when there is none", async () => {
    const db = createDbFromPool(shopPool);
    const writer = createPublishedArtworkImportWriter(db);
    const repository = createDrizzleArtworkCatalogueRepository(db);
    const suffix = `${Date.now()}-${crypto.randomUUID()}`;
    const artistSlug = `integration-preview-artist-${suffix}`;
    const small = `data:image/jpeg;base64,${"A".repeat(300)}`;
    const large = `data:image/jpeg;base64,${"A".repeat(3000)}`;
    const importWork = (key: string, primaryImageUrl: string | null) =>
      writer.importArtwork({
        importKey: `integration:preview:${suffix}:${key}`,
        slug: `integration-preview-${suffix}-${key}`,
        title: `Preview ${key}`,
        description: null,
        primaryImageUrl,
        artistSlug,
        artistDisplayName: "Preview Artist",
        eligibleForEditionAllocation: false,
      });
    const asset = (key: string, blurDataUrl: string | null, dominantHex: string | null) => ({
      key,
      kind: "artwork_image" as const,
      status: "active" as const,
      contentType: "image/webp",
      byteSize: 1,
      width: 10,
      height: 10,
      blurDataUrl,
      dominantHex,
    });
    const keys = {
      primary: `integration/${suffix}/primary.webp`,
      large: `integration/${suffix}/large.webp`,
      cover: `integration/${suffix}/cover.webp`,
    };
    await db
      .insert(shopMediaAsset)
      .values([
        asset(keys.primary, small, "#112233"),
        asset(keys.large, large, "#445566"),
        asset(keys.cover, small, "#778899"),
      ]);
    await importWork("primary", keys.primary);
    await importWork("large", keys.large);
    const withCover = await importWork("cover", null);
    await importWork("nothing", null);
    await db
      .insert(shopArtworkImage)
      .values({ artworkId: withCover.artworkId, mediaKey: keys.cover, position: 0 });

    const { items } = await repository.listPublicArtworks({
      limit: 50,
      filter: { q: "Preview Artist", artworkType: "all", sort: "titleAsc" },
    });
    const bySlug = new Map(items.map((item) => [item.slug, item]));
    const pick = (key: string) => bySlug.get(`integration-preview-${suffix}-${key}`);

    expect(pick("primary")).toMatchObject({ imageBlurDataUrl: small, imagePlate: "#112233" });
    // A preview of 1 KB or more is left off a list; the colour stays.
    expect(pick("large")).toMatchObject({ imageBlurDataUrl: null, imagePlate: "#445566" });
    // No primary picture: the first gallery picture is the cover, and it fills from its asset row.
    expect(pick("cover")).toMatchObject({
      imageUrl: keys.cover,
      imageBlurDataUrl: small,
      imagePlate: "#778899",
    });
    expect(pick("nothing")).toMatchObject({ imageBlurDataUrl: null, imagePlate: null });
  });

  it("finds the asset of a staff-made work whose primary column holds a resolved public URL", async () => {
    const db = createDbFromPool(shopPool);
    const writer = createPublishedArtworkImportWriter(db);
    const repository = createDrizzleArtworkCatalogueRepository(db);
    const suffix = `${Date.now()}-${crypto.randomUUID()}`;
    const artistSlug = `integration-resolved-artist-${suffix}`;
    const small = `data:image/jpeg;base64,${"A".repeat(300)}`;
    const keys = {
      withStorage: `integration/${suffix}/with-storage.webp`,
      noStorage: `integration/${suffix}/no-storage.webp`,
    };
    await db.insert(shopMediaAsset).values(
      [
        [keys.withStorage, "#0a0b0c"],
        [keys.noStorage, "#0d0e0f"],
      ].map(([key, dominantHex]) => ({
        key: key as string,
        kind: "artwork_image" as const,
        status: "active" as const,
        contentType: "image/webp",
        byteSize: 1,
        width: 10,
        height: 10,
        blurDataUrl: small,
        dominantHex: dominantHex as string,
      })),
    );
    const staffMade = async (name: string, key: string, resolved: string) => {
      const work = await writer.importArtwork({
        importKey: `integration:resolved:${suffix}:${name}`,
        slug: `integration-resolved-${suffix}-${name}`,
        title: `Resolved ${name}`,
        description: null,
        // What the staff writer stores: the resolved public URL, not the key.
        primaryImageUrl: resolved,
        artistSlug,
        artistDisplayName: "Resolved Artist",
        eligibleForEditionAllocation: false,
      });
      await db
        .insert(shopArtworkImage)
        .values({ artworkId: work.artworkId, mediaKey: key, position: 0 });
    };
    // With storage the column holds `storage.getPublicUrl(key)`; without, `/key`.
    await staffMade("with-storage", keys.withStorage, `https://cdn.test/${keys.withStorage}`);
    await staffMade("no-storage", keys.noStorage, `/${keys.noStorage}`);

    const { items } = await repository.listPublicArtworks({
      limit: 50,
      filter: { q: "Resolved Artist", artworkType: "all", sort: "titleAsc" },
    });
    const bySlug = new Map(items.map((item) => [item.slug, item]));
    expect(bySlug.get(`integration-resolved-${suffix}-with-storage`)).toMatchObject({
      imageBlurDataUrl: small,
      imagePlate: "#0a0b0c",
    });
    expect(bySlug.get(`integration-resolved-${suffix}-no-storage`)).toMatchObject({
      imageBlurDataUrl: small,
      imagePlate: "#0d0e0f",
    });
  });
});
