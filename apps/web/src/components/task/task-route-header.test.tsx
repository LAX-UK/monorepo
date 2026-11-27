import { describe, expect, it } from "vitest";
import { taskBackLinkFor } from "./task-route-header";

describe("taskBackLinkFor", () => {
  it("goes back to the gallery from ordinary task pages", () => {
    expect(taskBackLinkFor("/login")).toEqual({ href: "/", label: "Back to gallery" });
  });

  it("goes back to LAX Auctions from its sign-in hand-off", () => {
    expect(taskBackLinkFor("/auctions-sign-in")).toEqual({
      href: "https://auctions.lax.bid/",
      label: "Back to LAX Auctions",
    });
  });
});
