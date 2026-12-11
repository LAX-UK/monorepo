import { describe, expect, it } from "vitest";
import { artworkAlt, artworkImageAlts } from "./artwork-alt.js";
import { FACE_CAPTIONS } from "./face-captions.js";

const work = {
  title: "Evening sky over the Thames",
  artist: "Ada Moreau",
  year: 1998,
  medium: "Oil on canvas",
};

describe("artworkAlt", () => {
  it("names the title, artist, year and medium", () => {
    expect(artworkAlt(work)).toBe(
      "Evening sky over the Thames, by Ada Moreau, 1998. Oil on canvas.",
    );
  });

  it("leaves out a missing year with its punctuation", () => {
    expect(artworkAlt({ ...work, year: null })).toBe(
      "Evening sky over the Thames, by Ada Moreau. Oil on canvas.",
    );
  });

  it("leaves out a missing artist, as for a watch", () => {
    expect(
      artworkAlt({
        title: "Steel diver's wristwatch",
        year: 1968,
        medium: "Stainless steel, 40 mm",
      }),
    ).toBe("Steel diver's wristwatch, 1968. Stainless steel, 40 mm.");
  });

  it("leaves out a missing medium", () => {
    expect(artworkAlt({ title: "Untitled", artist: "Ada Moreau" })).toBe(
      "Untitled, by Ada Moreau.",
    );
  });

  it("is the title alone when nothing else is known", () => {
    expect(artworkAlt({ title: "Untitled" })).toBe("Untitled.");
  });

  it("treats blank parts as missing", () => {
    expect(artworkAlt({ title: "Untitled", artist: "  ", year: "", medium: " " })).toBe(
      "Untitled.",
    );
  });

  it("lets staff alt text win, trimmed", () => {
    expect(artworkAlt({ ...work, staffAlt: "  A pink sky above a river  " })).toBe(
      "A pink sky above a river",
    );
  });

  it("lets staff alt text win on a later picture too", () => {
    expect(
      artworkAlt({
        ...work,
        staffAlt: "Detail of the signature",
        position: { index: 2, count: 4 },
      }),
    ).toBe("Detail of the signature");
  });

  it("ignores whitespace-only staff alt text", () => {
    expect(artworkAlt({ ...work, staffAlt: "   " })).toBe(artworkAlt(work));
  });

  it("says which picture a later one is, with title and artist only", () => {
    expect(artworkAlt({ ...work, position: { index: 2, count: 4 } })).toBe(
      "Evening sky over the Thames, by Ada Moreau. Image 2 of 4.",
    );
  });

  it("says which picture a later one is when there is no artist", () => {
    expect(
      artworkAlt({ title: "Steel diver's wristwatch", position: { index: 3, count: 3 } }),
    ).toBe("Steel diver's wristwatch. Image 3 of 3.");
  });

  it("gives the first picture the full sentence, with no image count", () => {
    expect(artworkAlt({ ...work, position: { index: 1, count: 4 } })).toBe(artworkAlt(work));
  });

  it("gives a work with one picture the full sentence", () => {
    expect(artworkAlt({ ...work, position: { index: 1, count: 1 } })).toBe(artworkAlt(work));
  });

  it("does not double punctuation a title or medium already ends with", () => {
    expect(artworkAlt({ title: "Untitled No. 4.", medium: "Oil on canvas." })).toBe(
      "Untitled No. 4. Oil on canvas.",
    );
  });
});

describe("artworkAlt, views and closing punctuation", () => {
  it("names the view of a later picture in place of its number", () => {
    expect(
      artworkAlt({
        title: "Gold sovereign",
        artist: "B. Pistrucci",
        view: "Reverse",
        position: { index: 2, count: 2 },
      }),
    ).toBe("Gold sovereign, by B. Pistrucci. Reverse.");
  });

  it("adds the view after the details of the first picture", () => {
    expect(
      artworkAlt({
        title: "Gold sovereign",
        medium: "Gold",
        view: "Obverse",
        position: { index: 1, count: 2 },
      }),
    ).toBe("Gold sovereign. Gold. Obverse.");
  });

  it("does not add a full stop after a title ending in ?, ! or an ellipsis", () => {
    expect(artworkAlt({ title: "Why?" })).toBe("Why?");
    expect(artworkAlt({ title: "Look!", medium: "Oil" })).toBe("Look! Oil.");
    expect(artworkAlt({ title: "And so on…" })).toBe("And so on…");
  });
});

describe("artworkImageAlts", () => {
  it("passes the views through by index", () => {
    expect(artworkImageAlts({ title: "Sovereign" }, 2, undefined, FACE_CAPTIONS)).toEqual([
      "Sovereign. Obverse.",
      "Sovereign. Reverse.",
    ]);
  });

  it("builds one alt per picture, with staff alt text where it was written", () => {
    expect(artworkImageAlts(work, 3, [undefined, "Detail of the signature"])).toEqual([
      "Evening sky over the Thames, by Ada Moreau, 1998. Oil on canvas.",
      "Detail of the signature",
      "Evening sky over the Thames, by Ada Moreau. Image 3 of 3.",
    ]);
  });

  it("is empty for a work with no pictures", () => {
    expect(artworkImageAlts(work, 0)).toEqual([]);
  });
});
