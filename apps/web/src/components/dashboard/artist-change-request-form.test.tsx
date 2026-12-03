import { ArtistChangeRequestForm } from "@/components/dashboard/artist-change-request-form";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

function fill(label: string | RegExp, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe("ArtistChangeRequestForm", () => {
  it("labels every control, marking only the evidence as optional", () => {
    render(<ArtistChangeRequestForm recipient="catalogue@example.com" />);
    expect(screen.getByLabelText("Artist / maker name")).toBeRequired();
    expect(screen.getByLabelText("What needs to change?").tagName).toBe("SELECT");
    expect(screen.getByLabelText("Requested change")).toBeRequired();
    expect(screen.getByLabelText(/^Supporting evidence/)).not.toBeRequired();
    expect(screen.getByText("Optional")).toBeInTheDocument();
  });

  it("describes the chosen kind of change under its label", () => {
    render(<ArtistChangeRequestForm recipient="catalogue@example.com" />);
    const kind = screen.getByLabelText("What needs to change?");
    expect(kind).toHaveAccessibleDescription("Edit dates, education, exhibitions.");
    fireEvent.change(kind, { target: { value: "portrait" } });
    expect(kind).toHaveAccessibleDescription("Update or replace the headshot.");
  });

  it("offers the email draft only once the name and the change are filled in", () => {
    render(<ArtistChangeRequestForm recipient="catalogue@example.com" />);
    expect(screen.getByRole("button", { name: /Send request/ })).toBeDisabled();
    fill("Artist / maker name", "Hossein Zenderoudi");
    fill("Requested change", "Correct the date of birth.");
    const link = screen.getByRole("link", { name: /Send request/ });
    const href = link.getAttribute("href") ?? "";
    expect(href.startsWith("mailto:catalogue@example.com?")).toBe(true);
    expect(decodeURIComponent(href)).toContain("Hossein Zenderoudi");
  });
});
