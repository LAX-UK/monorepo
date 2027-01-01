import { describe, expect, it } from "vitest";
import { RECORD_SEARCH_SOURCES } from "./record-search.vm";

const [orders, artworks, artists, clients, enquiries] = RECORD_SEARCH_SOURCES as Required<
  typeof RECORD_SEARCH_SOURCES
>;

function searchable(capabilities: string[]) {
  return RECORD_SEARCH_SOURCES.filter((source) => source.allowed(capabilities)).map(
    (source) => source.path("x").split("?")[0],
  );
}

describe("who may search which records", () => {
  it("follows the capability that opens each list", () => {
    expect(searchable([])).toEqual([]);
    expect(searchable(["order.read"])).toEqual(["orders"]);
    expect(searchable(["artwork_price.write"])).toEqual(["artworks"]);
    expect(searchable(["catalogue.read"])).toEqual(["artworks", "artists"]);
    expect(searchable(["enquiry.read"])).toEqual(["enquiries"]);
    expect(searchable(["client.read_assigned"])).toEqual(["clients"]);
  });
});

describe("record search results", () => {
  it("asks each list for its first matches, within its search length", () => {
    expect(orders?.path("LAX-S-1 & co")).toBe("orders?q=LAX-S-1+%26+co&limit=5");
    expect(enquiries?.path("a".repeat(150))).toBe(`enquiries?q=${"a".repeat(100)}&limit=5`);
  });

  it("names an order by its reference and buyer, and opens its page", () => {
    expect(
      orders?.results([
        {
          orderId: "o1",
          reference: "LAX-S-10482",
          buyerName: "Ada Lovelace",
          buyerEmail: "ada@example.com",
        },
      ]),
    ).toEqual([
      {
        id: "orders:o1",
        group: "Orders",
        icon: "orders",
        label: "LAX-S-10482",
        hint: "Ada Lovelace",
        href: "/orders/o1",
      },
    ]);
  });

  it("opens artworks, artists, clients and enquiries on their own pages", () => {
    expect(
      artworks?.results([{ artworkId: "a1", title: "Tide", artistName: "J. Hale" }])[0],
    ).toMatchObject({ label: "Tide", hint: "J. Hale", href: "/artworks/a1" });
    expect(
      artists?.results([
        { artistId: "r1", displayName: "J. Hale", discipline: null, artworkCount: 2 },
      ])[0],
    ).toMatchObject({ label: "J. Hale", hint: "2 artworks", href: "/artists/r1" });
    expect(
      clients?.results([{ partyId: "p1", displayName: "North Gallery", email: null }])[0],
    ).toMatchObject({ label: "North Gallery", hint: "", href: "/clients/p1" });
    expect(
      enquiries?.results([
        {
          kind: "artwork",
          id: "e1",
          topic: "artwork",
          sender: { name: null, email: "sender@example.com" },
          artwork: { title: "Tide" },
        },
      ])[0],
    ).toMatchObject({
      id: "enquiries:artwork:e1",
      label: "sender@example.com",
      hint: "Tide",
      href: "/enquiries/artwork/e1",
    });
  });
});
