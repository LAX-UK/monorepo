import { describe, expect, it } from "vitest";
import { EDITION_LISTING_LABELS } from "./edition-listing.copy";
import { editionListingLabel, editionOption } from "./edition-lookup-option.vm";
import { artworkOption, editionLabel, ownedArtworkOptions, partyOption } from "./lookup-options.vm";

describe("picker options read by name, never by id", () => {
  it("shows a person by name with their email, which tells two of the same name apart", () => {
    expect(
      partyOption({
        partyId: "p1",
        displayName: "Ada Lovelace",
        kind: "person",
        email: "ada@example.com",
      }),
    ).toEqual({ id: "p1", label: "Ada Lovelace", description: "ada@example.com", meta: "Person" });
  });

  it("falls back to the kind of party when there is no email", () => {
    expect(
      partyOption({
        partyId: "p2",
        displayName: "Cavendish Gallery",
        kind: "gallery",
        email: null,
      }),
    ).toEqual({ id: "p2", label: "Cavendish Gallery", description: "Gallery" });
  });

  it("shows an artwork with its artist", () => {
    expect(
      artworkOption({ artworkId: "a1", title: "Vessel Study", artistName: "Theo Marsh" }),
    ).toEqual({ id: "a1", label: "Vessel Study", description: "Theo Marsh" });
  });

  it("keeps an artwork's listing price of one print, for a gallery sale to start from", () => {
    expect(
      artworkOption({
        artworkId: "a1",
        title: "Vessel Study",
        artistName: "Theo Marsh",
        printPricePence: 45_000,
      }),
    ).toEqual({ id: "a1", label: "Vessel Study", description: "Theo Marsh", pricePence: 45_000 });
    expect(
      artworkOption({ artworkId: "a1", title: "V", artistName: "T", printPricePence: null }),
    ).not.toHaveProperty("pricePence");
  });

  it("shows an edition as the work and its print label, with the artist and status", () => {
    const option = editionOption({
      editionId: "e2",
      artworkId: "a1",
      artworkTitle: "Vessel Study",
      artistName: "Theo Marsh",
      printLabel: "2/24",
      listingStatus: "authorised",
    });
    expect(option).toEqual({
      id: "e2",
      label: "Vessel Study, 2/24",
      description: "Theo Marsh",
      meta: "Available",
    });
    expect(editionLabel({ artworkTitle: "Open study", printLabel: "OE-0021" })).toBe(
      "Open study, OE-0021",
    );
  });

  it("words every listing status", () => {
    expect(editionListingLabel("not_authorised")).toBe("Not authorised");
    expect(editionListingLabel("something_new")).toBe("Something new");
  });
});

describe("ownedArtworkOptions", () => {
  const edition = (artworkId: string, artworkTitle: string, printLabel: string) => ({
    editionId: `${artworkId}-${printLabel}`,
    artworkId,
    artworkTitle,
    artworkSlug: artworkTitle.toLowerCase().replaceAll(" ", "-"),
    printLabel,
    listingStatus: "authorised",
    custodyStatus: "stored",
  });

  it("offers an artwork once however many editions of it the client holds", () => {
    const options = ownedArtworkOptions([
      edition("a1", "Vessel Study", "1/24"),
      edition("a2", "Night Garden", "OE-0007"),
      edition("a1", "Vessel Study", "2/24"),
    ]);
    expect(options).toEqual([
      { id: "a1", label: "Vessel Study", description: "Holds prints 1/24, 2/24" },
      { id: "a2", label: "Night Garden", description: "Holds print OE-0007" },
    ]);
  });

  it("offers nothing for a client with no editions", () => {
    expect(ownedArtworkOptions([])).toEqual([]);
  });
});

describe("edition listing labels", () => {
  it("has a label for exactly the known listing statuses", () => {
    expect(Object.keys(EDITION_LISTING_LABELS).sort()).toEqual(
      ["authorised", "held", "not_authorised", "reserved", "sold", "withdrawn"].sort(),
    );
  });

  it.each(Object.entries(EDITION_LISTING_LABELS))("labels %s as %s", (status, label) => {
    expect(editionListingLabel(status)).toBe(label);
    expect(label).toMatch(/^[A-Z]/);
    expect(label).not.toContain("_");
  });
});
