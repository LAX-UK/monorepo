import { describe, expect, it } from "vitest";
import { taskBackLinkFor } from "./task-route-header";

const site = new URL("https://auctions.lax.bid/");
const none = new URLSearchParams();

describe("taskBackLinkFor", () => {
  it("goes back to the gallery from ordinary task pages", () => {
    expect(taskBackLinkFor("/login", none, site)).toEqual({
      href: "/",
      label: "Back to gallery",
    });
  });

  it("goes back to the exact LAX Auctions page the sign-in link came from", () => {
    const search = new URLSearchParams({ returnUrl: "/auctions/12?lot=4" });
    expect(taskBackLinkFor("/auctions-sign-in", search, site)).toEqual({
      href: "https://auctions.lax.bid/auctions/12?lot=4",
      label: "Back to LAX Auctions",
    });
  });

  it("goes back to the LAX Auctions home without a usable link, never to another site", () => {
    for (const returnUrl of [null, "https://evil.example/x"]) {
      const search = new URLSearchParams(returnUrl ? { returnUrl } : {});
      expect(taskBackLinkFor("/auctions-sign-in", search, site).href).toBe(
        "https://auctions.lax.bid/",
      );
    }
  });

  it("uses the sign-out return address on the sign-out failed page", () => {
    const search = new URLSearchParams({
      redirectUrl: "https://auctions.lax.bid/auctions/12",
      returnUrl: "/ignored",
    });
    expect(taskBackLinkFor("/auctions-sign-in/sign-out-failed", search, site).href).toBe(
      "https://auctions.lax.bid/auctions/12",
    );
  });
});
