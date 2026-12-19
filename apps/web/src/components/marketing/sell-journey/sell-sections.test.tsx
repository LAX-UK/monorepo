import { SellPhotosSection } from "@/components/marketing/sell-journey/sell-photos-section";
import { SellPrepareSection } from "@/components/marketing/sell-journey/sell-prepare-section";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("sell page sections", () => {
  it("photo hints by department are closed panels that open one at a time", () => {
    render(<SellPhotosSection />);
    const watches = screen.getByText("Watches & clocks").closest("details");
    const cars = screen.getByText("Motor cars").closest("details");
    expect(watches).not.toHaveAttribute("open");
    expect(cars).not.toHaveAttribute("open");
    fireEvent.click(screen.getByText("Watches & clocks"));
    expect(watches).toHaveAttribute("open");
    // Opening a panel closes its neighbour (the panels share a name); jsdom does not do that
    // itself, so check the shared name that makes the browser do it.
    expect(watches?.getAttribute("name")).toBeTruthy();
    expect(watches?.getAttribute("name")).toBe(cars?.getAttribute("name"));
  });

  it("the six steps are summaries that can be opened and closed again", () => {
    render(<SellPrepareSection />);
    const summaries = document.querySelectorAll("summary");
    expect(summaries).toHaveLength(6);
    expect(summaries[0]?.textContent).toMatch(/^Step 1 — /);
    const first = summaries[0] as HTMLElement;
    fireEvent.click(first);
    expect(first.closest("details")).toHaveAttribute("open");
    fireEvent.click(first);
    expect(first.closest("details")).not.toHaveAttribute("open");
  });
});
