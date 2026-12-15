import { hangLot, hangSale } from "@/lib/hang/hang-fixtures";
import { saleListRow } from "@/lib/sale-list-row";
import { DEPARTMENTS } from "@auction/domain";
import type { Category } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import {
  ENDED_MENU_SALES_QUERY,
  type MenuSalesReader,
  OPEN_MENU_SALES_QUERY,
  composeMenuAuctions,
} from "./menu-auctions.composer";

const now = new Date("2026-12-14T12:00:00.000Z");
const options = { now: () => now };
const noDepartments = async (): Promise<Category[]> => [];
const category = (slug: string, over: Partial<Category> = {}): Category => ({
  id: `id-${slug}`,
  name: slug,
  slug,
  description: null,
  archived: false,
  sortOrder: 0,
  parentId: null,
  heroImageKey: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...over,
});
const withCategories = async () =>
  DEPARTMENTS.map((d) => category(d.slug, { heroImageKey: `staff/${d.slug}.jpg` }));
const upcoming = saleListRow(
  hangSale({
    id: "s",
    status: "scheduled",
    startTime: new Date("2026-12-16T12:00:00.000Z"),
    endTime: new Date("2026-12-18T12:00:00.000Z"),
  }),
  [],
);

describe("composeMenuAuctions", () => {
  it("reads open sales soonest first, and does not read ended sales when it has tiles", async () => {
    const read = vi.fn<MenuSalesReader>(async () => [upcoming]);
    const result = await composeMenuAuctions(read, noDepartments, options);
    expect(result?.tiles.map((t) => t.id)).toEqual(["s"]);
    expect(read).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledWith(OPEN_MENU_SALES_QUERY);
    expect(OPEN_MENU_SALES_QUERY).toMatchObject({
      statuses: ["active", "scheduled"],
      sort: "startAsc",
      limit: 18,
    });
  });

  it("reads ended sales only when nothing is open", async () => {
    const read = vi.fn<MenuSalesReader>(async () => []);
    expect(await composeMenuAuctions(read, noDepartments, options)).toBeNull();
    expect(read).toHaveBeenLastCalledWith(ENDED_MENU_SALES_QUERY);
  });

  it("shows departments, not results, when nothing is live or coming up", async () => {
    const day = 24 * 3_600_000;
    const finalRow = saleListRow(
      hangSale({
        id: "e1",
        status: "ended",
        startTime: new Date(now.getTime() - 5 * day),
        endTime: new Date(now.getTime() - 2 * day),
      }),
      [],
    );
    const read = vi.fn<MenuSalesReader>(async (query) =>
      query === OPEN_MENU_SALES_QUERY ? [] : [finalRow],
    );
    const result = await composeMenuAuctions(read, withCategories, options);
    expect(result?.kind).toBe("departments");
    expect(result?.tiles.map((t) => t.title)).toEqual([
      "Paintings",
      "Sculpture",
      "Photography",
      "Digital art",
      "Mixed media",
      "Drawings",
    ]);
    expect(result?.tiles.every((t) => !t.id.startsWith("e1"))).toBe(true);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("takes a department's picture from an ended sale's lot when staff set none", async () => {
    const lot = hangLot({
      id: "l",
      status: "ended",
      categoryId: "id-paintings",
      categoryIds: ["id-paintings"],
      images: ["/lot.jpg"],
    });
    const ended = saleListRow(hangSale({ id: "e1", status: "ended" }), [lot]);
    const read: MenuSalesReader = async (query) => (query === OPEN_MENU_SALES_QUERY ? [] : [ended]);
    const categories = async () => [
      category("paintings"),
      category("sculpture", { heroImageKey: "s.jpg" }),
      category("photography", { heroImageKey: "p.jpg" }),
    ];
    const result = await composeMenuAuctions(read, categories, options);
    expect(result?.tiles[0]).toMatchObject({
      title: "Paintings",
      picture: { kind: "work", src: expect.stringContaining("lot.jpg") },
    });
  });

  it("keeps departments with a staff picture when the ended read fails", async () => {
    const read: MenuSalesReader = async (query) => {
      if (query === OPEN_MENU_SALES_QUERY) return [];
      throw new Error("down");
    };
    const result = await composeMenuAuctions(read, withCategories, options);
    expect(result?.kind).toBe("departments");
  });

  it("returns none when nothing is open and no department has a picture", async () => {
    const read: MenuSalesReader = async () => [];
    expect(await composeMenuAuctions(read, noDepartments, options)).toBeNull();
    const bare = async () => DEPARTMENTS.map((d) => category(d.slug));
    expect(await composeMenuAuctions(read, bare, options)).toBeNull();
  });

  it("prefers sales over departments when any is live or coming up", async () => {
    const read: MenuSalesReader = async () => [upcoming];
    expect((await composeMenuAuctions(read, withCategories, options))?.kind).toBe("coming-up");
  });

  it("returns none when a read throws, and still builds tiles when departments fail", async () => {
    const down: MenuSalesReader = async () => {
      throw new Error("down");
    };
    expect(await composeMenuAuctions(down, noDepartments, options)).toBeNull();
    const result = await composeMenuAuctions(
      async () => [upcoming],
      async (): Promise<Category[]> => {
        throw new Error("down");
      },
      options,
    );
    expect(result?.tiles).toHaveLength(1);
  });

  it("returns none after the timeout", async () => {
    const slow: MenuSalesReader = () => new Promise(() => {});
    expect(await composeMenuAuctions(slow, noDepartments, { ...options, timeoutMs: 5 })).toBeNull();
  });
});
