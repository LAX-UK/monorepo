import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarketingForYouRow, forYouHeading, forYouSubtitle } from "./marketing-for-you-row.js";

describe("MarketingForYouRow", () => {
  it("says From <department>, Because you chose <department>, and links Change interests", () => {
    render(
      <MarketingForYouRow department="Paintings" changeInterestsHref="/settings#interests">
        <p>cards</p>
      </MarketingForYouRow>,
    );
    expect(screen.getByRole("heading", { name: "From Paintings" })).toBeInTheDocument();
    expect(screen.getByText("Because you chose Paintings")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Change interests/ })).toHaveAttribute(
      "href",
      "/settings#interests",
    );
    expect(screen.getByText("cards")).toBeInTheDocument();
  });

  it("names the region by its heading", () => {
    render(
      <MarketingForYouRow department="Watches" changeInterestsHref="/x">
        <p>c</p>
      </MarketingForYouRow>,
    );
    expect(screen.getByRole("region", { name: "From Watches" })).toBeInTheDocument();
  });

  it("builds the copy from one place", () => {
    expect(forYouHeading("Prints")).toBe("From Prints");
    expect(forYouSubtitle("Prints")).toBe("Because you chose Prints");
  });
});
