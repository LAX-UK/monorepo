import { describe, expect, it } from "vitest";
import {
  MODES,
  type Mode,
  type ProductSwitch,
  type SwitchConfig,
  booksTargetMode,
  documentTarget,
  mayClaim,
  parseBooksSwitchConfig,
  parseSwitchConfig,
  sendsForReal,
  validateProductSwitch,
  validateSwitchConfig,
} from "./source-switch.js";

const sw = (xero: Mode, books: Mode): ProductSwitch => ({ xero, books });
const all = (p: ProductSwitch): SwitchConfig => ({ bid: p, shop: p, lax_art: p });

describe("source switch policy", () => {
  it("every pair of modes is valid unless both are live", () => {
    for (const xero of MODES) {
      for (const books of MODES) {
        const r = validateProductSwitch("bid", sw(xero, books));
        expect(r.ok).toBe(!(xero === "live" && books === "live"));
      }
    }
  });
  it("names the single live source, or none", () => {
    expect(validateProductSwitch("bid", sw("live", "dry_run"))).toEqual({
      ok: true,
      value: "xero",
    });
    expect(validateProductSwitch("bid", sw("off", "live"))).toEqual({ ok: true, value: "books" });
    expect(validateProductSwitch("bid", sw("off", "test_org"))).toEqual({
      ok: true,
      value: "none",
    });
  });
  it("refuses two live sources with a message naming the product", () => {
    expect(validateProductSwitch("shop", sw("live", "live"))).toMatchObject({
      ok: false,
      refusal: { code: "two_live_sources", message: expect.stringContaining("shop") },
    });
  });
  it("refuses an unknown mode", () => {
    expect(validateProductSwitch("bid", sw("on" as Mode, "off"))).toMatchObject({
      refusal: { code: "bad_mode" },
    });
  });
  it("validates each product independently and reports the first failure", () => {
    expect(validateSwitchConfig({ ...all(sw("live", "off")), lax_art: sw("off", "live") })).toEqual(
      {
        ok: true,
        value: { bid: "xero", shop: "xero", lax_art: "books" },
      },
    );
    expect(
      validateSwitchConfig({ ...all(sw("live", "off")), shop: sw("live", "live") }),
    ).toMatchObject({
      ok: false,
      refusal: { code: "two_live_sources" },
    });
  });
  it("covers every product: a missing one is a typed refusal, never a throw", () => {
    for (const missing of ["bid", "shop", "lax_art"] as const) {
      const { [missing]: _gone, ...rest } = all(sw("off", "off"));
      expect(validateSwitchConfig(rest)).toMatchObject({
        ok: false,
        refusal: { code: "missing_product", message: expect.stringContaining(missing) },
      });
    }
    expect(validateSwitchConfig(undefined).ok).toBe(false);
    expect(validateSwitchConfig(null).ok).toBe(false);
    expect(validateSwitchConfig({ ...all(sw("off", "off")), shop: undefined })).toMatchObject({
      refusal: { code: "missing_product" },
    });
  });
  it("two live sources on Shop are caught however the config is built", () => {
    expect(
      validateSwitchConfig({
        bid: sw("off", "off"),
        shop: sw("live", "live"),
        lax_art: sw("off", "off"),
      }),
    ).toMatchObject({ refusal: { code: "two_live_sources" } });
  });
  it("parseSwitchConfig returns a config only when valid, copying the known fields", () => {
    expect(parseSwitchConfig({ ...all(sw("live", "off")), extra: 1 })).toEqual({
      ok: true,
      value: all(sw("live", "off")),
    });
    expect(parseSwitchConfig({ ...all(sw("off", "off")), bid: { xero: "off" } })).toMatchObject({
      refusal: { code: "bad_mode" },
    });
  });
  it("parseBooksSwitchConfig reads the Books mode alone: a bad or absent Xero mode cannot stop it", () => {
    const books = { bid: "off", shop: "dry_run", lax_art: "live" } as const;
    const withXero = (xero: unknown) => ({
      bid: { xero, books: books.bid },
      shop: { xero, books: books.shop },
      lax_art: { xero, books: books.lax_art },
    });
    const expected = {
      ok: true,
      value: { bid: { books: "off" }, shop: { books: "dry_run" }, lax_art: { books: "live" } },
    };
    for (const xero of ["garbage", undefined, null, "live"]) {
      expect(parseBooksSwitchConfig(withXero(xero))).toEqual(expected);
    }
  });
  it("parseBooksSwitchConfig refuses a bad Books mode or a missing product", () => {
    const ok3 = { bid: { books: "off" }, shop: { books: "off" }, lax_art: { books: "off" } };
    expect(parseBooksSwitchConfig({ ...ok3, shop: { books: "sometimes" } })).toMatchObject({
      refusal: { code: "bad_mode" },
    });
    expect(parseBooksSwitchConfig({ ...ok3, shop: {} })).toMatchObject({
      refusal: { code: "bad_mode" },
    });
    expect(parseBooksSwitchConfig({ bid: { books: "off" } })).toMatchObject({
      refusal: { code: "missing_product" },
    });
    expect(parseBooksSwitchConfig(null)).toMatchObject({ refusal: { code: "missing_product" } });
  });
  it("only live sends for real", () => {
    for (const m of MODES) expect(sendsForReal(sw(m, "off"), "xero")).toBe(m === "live");
  });
});

describe("document target", () => {
  it("is decided by the Books mode alone, whatever the Xero mode is", () => {
    for (const xero of MODES) {
      for (const books of MODES) {
        const expected = books === "off" ? null : { provider: "books", mode: books };
        expect(documentTarget(sw(xero, books))).toEqual(expected);
        expect(documentTarget(sw(xero, books))).toEqual(documentTarget(sw("off", books)));
      }
    }
  });
  it("aims at Books in its own mode, and nowhere when Books is off", () => {
    expect(documentTarget(sw("live", "test_org"))).toEqual({ provider: "books", mode: "test_org" });
    expect(documentTarget(sw("dry_run", "live"))).toEqual({ provider: "books", mode: "live" });
    expect(documentTarget(sw("off", "dry_run"))).toEqual({ provider: "books", mode: "dry_run" });
    expect(documentTarget(sw("live", "off"))).toBeNull();
    expect(documentTarget(sw("dry_run", "off"))).toBeNull();
  });
  it("is claimed only by the provider and mode it was created for", () => {
    for (const xero of MODES) {
      for (const books of MODES) {
        if (xero === "live" && books === "live") continue;
        const now = sw(xero, books);
        for (const created of [
          sw("live", "test_org"),
          sw("test_org", "live"),
          sw("off", "dry_run"),
        ]) {
          const target = documentTarget(created);
          for (const provider of ["xero", "books"] as const) {
            const expected =
              target !== null && target.provider === provider && now[provider] === target.mode;
            expect(mayClaim(target, now, provider)).toBe(expected);
          }
        }
      }
    }
  });
  it("lets a test_org or dry_run claimer take nothing that was aimed live", () => {
    const live = documentTarget(sw("off", "live"));
    expect(mayClaim(live, sw("off", "test_org"), "books")).toBe(false);
    expect(mayClaim(live, sw("off", "dry_run"), "books")).toBe(false);
    expect(mayClaim(live, sw("off", "live"), "books")).toBe(true);
    expect(mayClaim(live, sw("live", "off"), "xero")).toBe(false);
  });
  it("does not re-aim after a switch flip", () => {
    const target = documentTarget(sw("off", "test_org"));
    expect(mayClaim(target, sw("off", "live"), "books")).toBe(false);
    expect(mayClaim(target, sw("off", "dry_run"), "books")).toBe(false);
    expect(mayClaim(target, sw("off", "test_org"), "xero")).toBe(false);
    expect(mayClaim(null, sw("live", "live"), "xero")).toBe(false);
  });
});

describe("Books target mode", () => {
  it("is Books' own mode, or null when Books is off, for every Xero mode", () => {
    for (const xero of MODES) {
      for (const books of MODES) {
        expect(booksTargetMode(sw(xero, books))).toBe(books === "off" ? null : books);
      }
    }
  });
  it("is not changed by the Xero mode: Xero live no longer takes Books' documents away", () => {
    for (const books of MODES) {
      const results = MODES.map((xero) => booksTargetMode(sw(xero, books)));
      expect(new Set(results).size).toBe(1);
    }
    expect(booksTargetMode(sw("live", "dry_run"))).toBe("dry_run");
    expect(booksTargetMode(sw("live", "test_org"))).toBe("test_org");
    expect(booksTargetMode(sw("dry_run", "dry_run"))).toBe("dry_run");
  });
  it("reads only the Books mode: a value with no Xero mode at all gives the same answer", () => {
    for (const books of MODES) {
      expect(booksTargetMode({ books })).toBe(booksTargetMode(sw("live", books)));
      expect(documentTarget({ books })).toEqual(documentTarget(sw("live", books)));
    }
  });
});
