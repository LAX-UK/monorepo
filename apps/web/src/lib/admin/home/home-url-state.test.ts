import { describe, expect, it } from "vitest";
import {
  DEFAULT_HOME_URL_STATE,
  buildHomeHref,
  isCurrentHomeState,
  parseHomeUrlState,
} from "./home-url-state";

describe("parseHomeUrlState", () => {
  it("defaults to 30 days and All", () => {
    expect(parseHomeUrlState({})).toEqual({ period: "30d", dept: "all" });
  });

  it.each(["7d", "30d", "90d", "sale"] as const)("reads period %s", (period) => {
    expect(parseHomeUrlState({ period }).period).toBe(period);
  });

  it("reads a department", () => {
    expect(parseHomeUrlState({ dept: "watches-clocks" }).dept).toBe("watches-clocks");
  });

  it("falls back on a bad period without losing the department", () => {
    expect(parseHomeUrlState({ period: "yesterday", dept: "watches-clocks" })).toEqual({
      period: "30d",
      dept: "watches-clocks",
    });
  });

  it("falls back on a bad department without losing the period", () => {
    expect(parseHomeUrlState({ period: "7d", dept: "nonsense" })).toEqual({
      period: "7d",
      dept: "all",
    });
  });

  it("takes the first of a repeated key and survives empty values", () => {
    expect(parseHomeUrlState({ period: ["90d", "7d"] }).period).toBe("90d");
    expect(parseHomeUrlState({ period: "", dept: "" })).toEqual(DEFAULT_HOME_URL_STATE);
  });

  it("uses the remembered choice as the fallback", () => {
    const remembered = { period: "90d", dept: "watches-clocks" } as const;
    expect(parseHomeUrlState({}, remembered)).toEqual(remembered);
    expect(parseHomeUrlState({ period: "7d" }, remembered).period).toBe("7d");
  });
});

describe("buildHomeHref", () => {
  it("is the plain address only when nothing is given", () => {
    expect(buildHomeHref()).toBe("/admin");
  });

  it("writes the defaults too, so they stay reachable from a remembered choice", () => {
    expect(buildHomeHref({ period: "30d", dept: "all" })).toBe("/admin?period=30d&dept=all");
    const remembered = { period: "90d", dept: "watches-clocks" } as const;
    const parse = (href: string) =>
      parseHomeUrlState(Object.fromEntries(new URL(href, "http://x").searchParams), remembered);
    expect(parse(buildHomeHref({ period: "30d" })).period).toBe("30d");
    expect(parse(buildHomeHref({ dept: "all" })).dept).toBe("all");
    expect(parse(buildHomeHref({ period: "30d", dept: "all" }))).toEqual({
      period: "30d",
      dept: "all",
    });
    expect(parse(buildHomeHref())).toEqual(remembered);
  });

  it("writes what differs", () => {
    expect(buildHomeHref({ period: "sale" })).toBe("/admin?period=sale");
    expect(buildHomeHref({ dept: "watches-clocks" })).toBe("/admin?dept=watches-clocks");
  });

  it("keeps other query values but never a stale period or department", () => {
    expect(buildHomeHref({ period: "7d" }, { item: "x", period: "90d", dept: "y" })).toBe(
      "/admin?item=x&period=7d",
    );
  });

  it("round-trips through the parser", () => {
    const state = { period: "90d", dept: "watches-clocks" } as const;
    const query = Object.fromEntries(new URL(buildHomeHref(state), "http://x").searchParams);
    expect(parseHomeUrlState(query)).toEqual(state);
  });
});

describe("isCurrentHomeState", () => {
  it("compares only what is given", () => {
    const current = { period: "7d", dept: "all" } as const;
    expect(isCurrentHomeState(current, { period: "7d" })).toBe(true);
    expect(isCurrentHomeState(current, { period: "30d" })).toBe(false);
    expect(isCurrentHomeState(current, { dept: "all" })).toBe(true);
  });
});
