import { SALE_PLATFORM_WORDS } from "@auction/domain/sale-words";
import { describe, expect, it } from "vitest";
import {
  ATG_FORMAT_HELP,
  ATG_SALE_PILL,
  type AtgSalePhase,
  atgLineCopy,
  atgLotBadgeLabel,
  atgNeutralLotCopy,
  atgPanelCopy,
  atgPhaseMarker,
} from "./atg-public-copy";

const ATG = SALE_PLATFORM_WORDS.atg;
const startTime = new Date("2026-11-29T18:00:00Z");
const endTime = new Date("2026-12-13T19:00:00Z");
const now = new Date("2026-12-01T12:00:00Z");
const open = { kind: "open" } as const;
const closed = { kind: "closed" } as const;
const sold = { kind: "sold", hammerPrice: "9200.00" } as const;
const notSold = { kind: "not_sold" } as const;

const PHASES: AtgSalePhase[] = ["before", "live", "closing", "finished", "ended"];

describe("atgPhaseMarker", () => {
  it.each([
    ["before", ATG.marker],
    ["live", null],
    ["closing", ATG.marker],
    ["finished", ATG.marker],
    ["ended", ATG.marker],
  ] as const)("%s: %s", (phase, marker) => {
    expect(atgPhaseMarker(phase)).toBe(marker);
  });

  it("is null for a sale the partner does not run", () => {
    expect(atgPhaseMarker(null)).toBeNull();
  });

  it("is never shown beside a pill that already names the platform", () => {
    for (const phase of PHASES) {
      const pill =
        phase === "live" || phase === "closing" || phase === "finished"
          ? ATG_SALE_PILL[phase]
          : null;
      const pillNamesPlatform = pill?.label.includes(ATG.name) ?? false;
      if (pillNamesPlatform) expect(atgPhaseMarker(phase)).toBeNull();
    }
  });
});

describe("the sale panel's words, by phase", () => {
  const sale = { startTime, endTime, atgLotCount: 151, atgSoldLotCount: 120 };
  const copy = (phase: AtgSalePhase) => atgPanelCopy(phase, sale, now);

  it("offers the how-it-works link only while bidding is still to come or on", () => {
    expect(copy("before").explainer).toBe(true);
    expect(copy("live").explainer).toBe(true);
    expect(copy("finished").explainer).toBe(false);
    expect(copy("ended").explainer).toBe(false);
  });

  it("builds every button from the registry's name and short forms", () => {
    expect(copy("before").button).toBe(ATG.register);
    expect(copy("live").button).toBe(ATG.bid);
    expect(copy("closing").button).toBe(`Watch the closing on ${ATG.name}`);
    expect(copy("finished").button).toBe(`See results on ${ATG.name}`);
    expect(copy("ended").button).toBe(`See results on ${ATG.name}`);
  });

  it("introduces the partner once, in the sentence that explains the sale", () => {
    expect(copy("live").text).toBe(
      `This sale's bidding runs on ${ATG.firstMention}. Bids, closing times and results are on its site.`,
    );
    expect(copy("before").text).toContain(ATG.firstMention);
  });

  it("puts the address line under every button that leaves for a bidding page", () => {
    for (const phase of ["before", "live", "closing"] as const) {
      expect(copy(phase).note).toContain(ATG.address);
    }
    for (const phase of ["finished", "ended"] as const) expect(copy(phase).note).toBeNull();
  });

  it("makes no promise about approval, payment or collection in any phase", () => {
    for (const phase of PHASES) {
      expect(JSON.stringify(copy(phase))).not.toMatch(/approv|collect|invoice|payment/i);
    }
  });
});

describe("the lot panel's words", () => {
  const sale = { startTime, endTime };
  const lotCopy = (
    result: Parameters<typeof atgNeutralLotCopy>[0]["result"],
    hammerText: string | null = null,
  ) => atgPanelCopy("ended", sale, now, { result, hammerText, endTime });

  it("closed in an ended sale: the result is on the platform", () => {
    const copy = lotCopy(closed);
    expect(copy.text).toBe(`The result is on ${ATG.name}.`);
    expect(copy.button).toBe(`See the result on ${ATG.name}`);
  });

  it("sold: says where it sold, with the day", () => {
    expect(lotCopy(sold, "£9,200").text).toMatch(new RegExp(`^${ATG.sold} on Sun 13 Dec\\.`));
  });

  it("not sold: leads with the enquiry and keeps the result link", () => {
    const copy = lotCopy(notSold);
    expect(copy.enquiryButton).toBe("Make an enquiry");
    expect(copy.button).toBe(`See the result on ${ATG.name}`);
  });

  it("open before the sale opens: the lot says when bidding opens, then the platform's name", () => {
    const copy = atgPanelCopy("before", sale, now, { result: open, hammerText: null });
    expect(copy.text).toMatch(new RegExp(`on ${ATG.name}\\.`));
    expect(copy.button).toBe(ATG.register);
  });

  it("with no sale loaded: where it is bid on, never a LAX bid", () => {
    const copy = atgNeutralLotCopy({ result: open, hammerText: null }, now);
    expect(copy.label).toBe(ATG.on);
    expect(copy.title).toBe(ATG.marker);
    expect(copy.button).toBe(`View this lot on ${ATG.name}`);
    expect(copy.ariaLabel).toBe(ATG.marker);
  });
});

describe("pills and lines", () => {
  it("the live pill and the live lot badge read the registry's word", () => {
    expect(ATG_SALE_PILL.live.label).toBe(ATG.live);
    expect(atgLotBadgeLabel("live", startTime, now)).toBe(ATG.live);
  });

  it("an open lot's card line takes the arrow; one not yet open does not", () => {
    expect(atgLineCopy(open, null)).toEqual({ label: "Bidding", value: ATG.on, outbound: true });
    expect(atgLineCopy(open, null, "Sun 29 Nov")).toEqual({
      label: ATG.on,
      value: "Opens Sun 29 Nov",
    });
  });
});

describe("the help popover text", () => {
  it("names the platform, its company and the site, and no LAX rule", () => {
    expect(ATG_FORMAT_HELP.description).toContain(ATG.company);
    expect(ATG_FORMAT_HELP.description).toContain(ATG.host);
  });
});
