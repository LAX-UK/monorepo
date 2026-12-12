/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { InfoPage } from "./info-page";
import { InfoSection } from "./info-section";

afterEach(cleanup);

describe("InfoPage", () => {
  it("puts the title above the sections and adds no side rail or date", () => {
    render(
      <InfoPage title={<h1>Contact</h1>}>
        <InfoSection title="Enquiries">Write to us.</InfoSection>
      </InfoPage>,
    );
    const heading = screen.getByRole("heading", { level: 1 });
    const section = screen.getByRole("region", { name: "Enquiries" });
    expect(
      heading.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Policies and information" })).toBeNull();
    expect(screen.queryByText(/Last updated/)).toBeNull();
  });

  it("leaves room for the fixed header", () => {
    const { container } = render(<InfoPage title={null}>x</InfoPage>);
    expect(container.firstElementChild?.className).toContain("pt-[var(--header-height)]");
  });
});

describe("InfoSection", () => {
  it("names its region by its heading and is a link target", () => {
    render(
      <InfoSection title="Registration" id="registration">
        Text
      </InfoSection>,
    );
    const region = screen.getByRole("region", { name: "Registration" });
    expect(region.id).toBe("registration");
    expect(screen.getByRole("heading", { level: 2, name: "Registration" })).toBeInTheDocument();
  });

  it("keeps prose to a readable measure unless asked to be wide", () => {
    const { container, rerender } = render(<InfoSection title="A">Text</InfoSection>);
    expect(container.innerHTML).toContain("max-w-[65ch]");
    rerender(
      <InfoSection title="A" layout="wide">
        Text
      </InfoSection>,
    );
    expect(container.innerHTML).not.toContain("max-w-[65ch]");
  });
});
