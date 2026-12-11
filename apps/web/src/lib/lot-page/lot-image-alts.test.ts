import { describe, expect, it } from "vitest";
import { lotImageAlts } from "./lot-image-alts";

const lot = {
  title: "Evening sky over the Thames",
  medium: "Oil on canvas",
  images: ["/a.jpg", "/b.jpg", "/c.jpg"],
  marketingDetails: { imageAlts: [undefined, "Detail of the signature"] },
};

describe("lotImageAlts", () => {
  it("words the first picture with title, artist and medium, with no year", () => {
    expect(lotImageAlts(lot, "Ada Moreau")[0]).toBe(
      "Evening sky over the Thames, by Ada Moreau. Oil on canvas.",
    );
  });

  it("says which later picture it is, and keeps the alt text staff wrote", () => {
    expect(lotImageAlts(lot, "Ada Moreau").slice(1)).toEqual([
      "Detail of the signature",
      "Evening sky over the Thames, by Ada Moreau. Image 3 of 3.",
    ]);
  });

  it("reads naturally for a department with no artist", () => {
    expect(
      lotImageAlts(
        { title: "Steel diver's wristwatch", medium: "Stainless steel, 40 mm", images: ["/w.jpg"] },
        null,
      ),
    ).toEqual(["Steel diver's wristwatch. Stainless steel, 40 mm."]);
  });

  it("names the obverse and reverse of a coin, and keeps staff alt text", () => {
    const coin = {
      title: "Gold sovereign",
      medium: "Gold",
      images: ["/o.jpg", "/r.jpg"],
      marketingDetails: { imageAlts: [undefined, undefined] },
    };
    expect(lotImageAlts(coin, null, ["Obverse", "Reverse"])).toEqual([
      "Gold sovereign. Gold. Obverse.",
      "Gold sovereign. Reverse.",
    ]);
    expect(
      lotImageAlts({ ...coin, marketingDetails: { imageAlts: ["Head of the king"] } }, null, [
        "Obverse",
        "Reverse",
      ])[0],
    ).toBe("Head of the king");
  });
});
