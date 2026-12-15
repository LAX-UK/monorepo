import { SellPeople } from "@/components/marketing/sell/sell-people";
import { GALLERY_CONTACT } from "@auction/branding";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("SellPeople", () => {
  it("is the shared team band titled Our specialists, with the gallery's direct lines", () => {
    render(<SellPeople />);
    expect(screen.getByRole("heading", { name: "Our specialists" })).toBeTruthy();
    expect(screen.getByRole("link", { name: GALLERY_CONTACT.phone })).toBeTruthy();
    expect(screen.getByText(/Opening hours/)).toBeTruthy();
    expect(screen.getByText(/Address/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Talk to a specialist" })).toBeTruthy();
  });

  it("names no one", () => {
    render(<SellPeople contactType="estate" />);
    expect(screen.getByTestId("sell-people").querySelectorAll("img")).toHaveLength(0);
    expect(
      screen.getByRole("link", { name: "Talk to a specialist" }).getAttribute("href"),
    ).toContain("estate");
  });
});
