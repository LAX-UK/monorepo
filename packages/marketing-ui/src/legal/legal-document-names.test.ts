import { describe, expect, it } from "vitest";
import {
  LEGAL_DOCUMENT_NAMES,
  LEGAL_DOCUMENT_TITLES,
  legalDocumentNamesFor,
  legalDocumentTitlesFor,
} from "./legal-document-names.js";

describe("legal document names and titles", () => {
  it("gives every document a short name and a full title for each company", () => {
    for (const entity of ["london-auction-xchange", "london-art-exchange"] as const) {
      for (const kind of ["terms", "privacy", "cookies"] as const) {
        expect(LEGAL_DOCUMENT_NAMES[entity][kind]).not.toBe("");
        expect(LEGAL_DOCUMENT_TITLES[entity][kind]).not.toBe("");
      }
    }
  });

  it("finds a product's documents by the company that runs it", () => {
    expect(legalDocumentNamesFor("bid").terms).toBe("Terms");
    expect(legalDocumentTitlesFor("bid").terms).toBe("Conditions of business");
    expect(legalDocumentNamesFor("shop").cookies).toBe("Cookie notice");
    expect(legalDocumentTitlesFor("art").terms).toBe("Website and gallery sale terms");
  });

  it("writes every name and title in sentence case", () => {
    const words = [
      ...Object.values(LEGAL_DOCUMENT_NAMES),
      ...Object.values(LEGAL_DOCUMENT_TITLES),
    ].flatMap((set) => Object.values(set).flatMap((text) => text.split(" ").slice(1)));
    for (const word of words) expect(word).toBe(word.toLowerCase());
  });
});
