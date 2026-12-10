import { SALE_PLATFORM_WORDS } from "@auction/domain/sale-words";
import { describe, expect, it } from "vitest";
import {
  type SaleFormatExplainerContext,
  resolveSaleFormatExplainer,
  saleFormatExplainerAriaLabel,
  saleFormatExplainerContextFromSale,
} from "./sale-format-explainer";

describe("resolveSaleFormatExplainer", () => {
  it("returns only online steps — no other mode titles present", () => {
    const vm = resolveSaleFormatExplainer({ deliveryMode: "online" });
    expect(vm.mode).toBe("online");
    expect(vm.title).toBe("Online auction");
    expect(vm.steps.every((s) => s.title !== "Attend and bid live")).toBe(true);
    expect(vm.steps.every((s) => s.title !== "Bid online or in the room")).toBe(true);
  });

  it("words the tagline from the format, naming the venue of a room sale", () => {
    expect(resolveSaleFormatExplainer({ deliveryMode: "online" }).tagline).toBe(
      "Timed. Each lot closes at its own time.",
    );
    expect(resolveSaleFormatExplainer({ deliveryMode: "onsite", venue: "London" }).tagline).toBe(
      "Live with an auctioneer in London. Bid in person, by telephone or with an absentee bid.",
    );
    expect(resolveSaleFormatExplainer({ deliveryMode: "hybrid" }).tagline).toBe(
      "Live with an auctioneer. Bid in the room, or live online as each lot is offered.",
    );
  });

  it("online close step includes sale end date when provided", () => {
    const vm = resolveSaleFormatExplainer({
      deliveryMode: "online",
      saleEndTime: new Date("2026-07-15T14:00:00Z"),
    });
    const closeStep = vm.steps.find((s) => s.title === "Timed lot close");
    expect(closeStep).toBeDefined();
    expect(closeStep?.description).toContain("catalogue closes on");
    expect(closeStep?.description).toContain("Jul 2026");
  });

  it("online close step omits date when saleEndTime is absent", () => {
    const vm = resolveSaleFormatExplainer({ deliveryMode: "online" });
    const closeStep = vm.steps.find((s) => s.title === "Timed lot close");
    expect(closeStep?.description).not.toContain("catalogue closes on");
  });

  it("online never shows stream step even when streamUrl is set", () => {
    const vm = resolveSaleFormatExplainer({
      deliveryMode: "online",
      streamUrl: "https://www.youtube.com/watch?v=jNQXAC9IVRw",
    });
    expect(vm.steps.every((s) => s.title !== "Watch the broadcast")).toBe(true);
    expect(vm.footnotes).toHaveLength(0);
  });

  it("online without streamUrl omits stream step and footnote", () => {
    const vm = resolveSaleFormatExplainer({
      deliveryMode: "online",
    });
    expect(vm.steps.every((s) => s.title !== "Watch the broadcast")).toBe(true);
    expect(vm.footnotes).toHaveLength(0);
  });

  it("hybrid gated copy mentions on-block when allowOnlineBidsBeforeGoLive is false", () => {
    const vm = resolveSaleFormatExplainer({
      deliveryMode: "hybrid",
      allowOnlineBidsBeforeGoLive: false,
    });
    expect(vm.description).toContain("on the block");
    const bidStep = vm.steps.find((s) => s.title === "Bid online or in the room");
    expect(bidStep?.description).toContain("on the block");
  });

  it("hybrid ungated copy does not mention on-block when allowOnlineBidsBeforeGoLive is true", () => {
    const vm = resolveSaleFormatExplainer({
      deliveryMode: "hybrid",
      allowOnlineBidsBeforeGoLive: true,
    });
    expect(vm.description).not.toContain("on the block");
    const bidStep = vm.steps.find((s) => s.title === "Bid online or in the room");
    expect(bidStep?.description).not.toContain("on the block");
  });

  it("hybrid without explicit allowOnlineBidsBeforeGoLive defaults to gated", () => {
    const vm = resolveSaleFormatExplainer({ deliveryMode: "hybrid" });
    expect(vm.description).toContain("on the block");
  });

  it("onsite shows stream step when streamUrl is set", () => {
    const vm = resolveSaleFormatExplainer({
      deliveryMode: "onsite",
      streamUrl: "https://stream.example.com",
    });
    const streamStep = vm.steps.find((s) => s.title === "Watch the broadcast");
    expect(streamStep).toBeDefined();
    expect(streamStep?.description).toContain("live stream is available for this sale");
    expect(vm.footnotes).toHaveLength(0);
  });

  it("onsite omits stream step and adds unavailable footnote when no streamUrl", () => {
    const vm = resolveSaleFormatExplainer({ deliveryMode: "onsite" });
    expect(vm.steps.every((s) => s.title !== "Watch the broadcast")).toBe(true);
    expect(vm.footnotes).toHaveLength(1);
    expect(vm.footnotes[0]).toContain("not listed for this sale");
  });

  it("hybrid shows stream step when streamUrl present", () => {
    const vm = resolveSaleFormatExplainer({
      deliveryMode: "hybrid",
      streamUrl: "https://stream.example.com",
      allowOnlineBidsBeforeGoLive: true,
    });
    const streamStep = vm.steps.find((s) => s.title === "Watch the broadcast");
    expect(streamStep).toBeDefined();
    expect(vm.footnotes).toHaveLength(0);
  });

  it("hybrid without streamUrl adds unavailable footnote", () => {
    const vm = resolveSaleFormatExplainer({
      deliveryMode: "hybrid",
      allowOnlineBidsBeforeGoLive: true,
    });
    expect(vm.footnotes).toHaveLength(1);
    expect(vm.footnotes[0]).toContain("not listed for this sale");
  });

  it("online has the laptop icon", () => {
    expect(resolveSaleFormatExplainer({ deliveryMode: "online" }).iconName).toBe("Laptop");
  });

  it("onsite has the map pin icon", () => {
    expect(resolveSaleFormatExplainer({ deliveryMode: "onsite" }).iconName).toBe("MapPin");
  });
});

describe("saleFormatExplainerAriaLabel", () => {
  it("returns mode-specific label", () => {
    expect(saleFormatExplainerAriaLabel("online")).toBe("About this sale format: Online");
    expect(saleFormatExplainerAriaLabel("onsite")).toBe("About this sale format: In the room");
    expect(saleFormatExplainerAriaLabel("hybrid")).toBe(
      "About this sale format: In the room and online",
    );
  });
});

const atgSale = (overrides: Partial<Parameters<typeof saleFormatExplainerContextFromSale>[0]>) => ({
  deliveryMode: "online" as const,
  endTime: new Date("2026-12-13"),
  streamUrl: null,
  allowOnlineBidsBeforeGoLive: false,
  status: "draft" as const,
  sellingPlatform: "atg" as const,
  atgDistribution: "public_marketplace" as const,
  atgAuctionState: "live" as const,
  ...overrides,
});

describe("saleFormatExplainerContextFromSale", () => {
  it("maps sale fields to context shape", () => {
    const sale = {
      deliveryMode: "hybrid" as const,
      endTime: new Date("2026-07-01"),
      streamUrl: "https://stream.example.com",
      allowOnlineBidsBeforeGoLive: false,
      status: "scheduled" as const,
    };
    const ctx: SaleFormatExplainerContext = saleFormatExplainerContextFromSale(sale);
    expect(ctx.deliveryMode).toBe("hybrid");
    expect(ctx.saleEndTime).toEqual(sale.endTime);
    expect(ctx.streamUrl).toBe(sale.streamUrl);
    expect(ctx.allowOnlineBidsBeforeGoLive).toBe(false);
    expect(ctx.platform).toBe("lax");
  });

  it("reads a sale run on the partner platform as an online ATG sale, whatever its LAX format", () => {
    const ctx = saleFormatExplainerContextFromSale(atgSale({ deliveryMode: "hybrid" }));
    expect(ctx.platform).toBe("atg");
    expect(ctx.deliveryMode).toBe("online");
  });

  it("keeps an ATG sale that is not public on the LAX words", () => {
    const ctx = saleFormatExplainerContextFromSale(atgSale({ atgDistribution: "private_test" }));
    expect(ctx.platform).toBe("lax");
  });

  it("keeps a test ATG sale on the LAX words", () => {
    // isTest is not in the context's field list; the full sale object carries it at run time.
    const testSale = { ...atgSale({}), isTest: true };
    const ctx = saleFormatExplainerContextFromSale(testSale);
    expect(ctx.platform).toBe("lax");
  });
});

describe("format by platform", () => {
  const LAX_OWN_RULES = [/maximum bid/i, /30[- ]second/i, /extend/i, /approv/i, /final 2 minutes/i];
  const modes = ["online", "onsite", "hybrid"] as const;

  it.each(modes)("LAX %s keeps its own text", (deliveryMode) => {
    const lax = resolveSaleFormatExplainer({ deliveryMode, platform: "lax" });
    expect(lax).toEqual(resolveSaleFormatExplainer({ deliveryMode }));
  });

  it.each(modes)("ATG overrides the %s format with the partner text", (deliveryMode) => {
    const vm = resolveSaleFormatExplainer({ deliveryMode, platform: "atg" });
    expect(vm.mode).toBe("online");
    expect(vm.title).toBe(`Online auction on ${SALE_PLATFORM_WORDS.atg.name}`);
  });

  it("ATG text introduces the partner, its company and the site, as the design words it", () => {
    const { name, company, host, firstMention } = SALE_PLATFORM_WORDS.atg;
    const vm = resolveSaleFormatExplainer({ deliveryMode: "online", platform: "atg" });
    expect(vm.tagline).toBe(`Listed here; bidding runs on ${firstMention}.`);
    expect(vm.description).toBe(
      `${name} is ${company}, the company behind the-saleroom. It runs the bidding for this sale on ${host}.`,
    );
    expect(vm.steps.map((step) => step.title)).toEqual([
      "Sign in",
      "Register for this sale",
      "Bid there.",
    ]);
  });

  it("ATG text says results are shown here after the sale", () => {
    const vm = resolveSaleFormatExplainer({ deliveryMode: "online", platform: "atg" });
    expect(vm.steps.at(-1)?.description).toMatch(/Results appear here after the sale\./);
  });

  it("ATG text carries none of the LAX own-rules phrases", () => {
    const vm = resolveSaleFormatExplainer({ deliveryMode: "online", platform: "atg" });
    const text = [
      vm.tagline,
      vm.description,
      ...vm.steps.flatMap((s) => [s.title, s.description]),
      ...vm.footnotes,
    ].join(" ");
    for (const phrase of LAX_OWN_RULES) expect(text).not.toMatch(phrase);
  });

  it("ATG text promises nothing about approval, payment or collection", () => {
    const vm = resolveSaleFormatExplainer({ deliveryMode: "online", platform: "atg" });
    const text = [vm.description, ...vm.steps.map((s) => s.description)].join(" ");
    expect(text).not.toMatch(/approv|pay|collect|invoice/i);
  });
});
