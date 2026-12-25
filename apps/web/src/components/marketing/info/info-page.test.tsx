/** @vitest-environment jsdom */
import {
  AFTER_LIVE_PICTURE_TITLE,
  AFTER_PICTURE_TITLE,
} from "@auction/marketing-ui/page-title/title-look";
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

describe("InfoPage cover spacing", () => {
  const BAND =
    "[header:is([data-variant=photo],[data-variant=object]):not(:has([data-title-picture-failed]))~&]";

  it("adds top spacing to the content, keyed to a photo or object band before it", () => {
    const { container } = render(
      <InfoPage title={<header data-variant="object">Cover</header>}>x</InfoPage>,
    );
    const content = container.firstElementChild?.lastElementChild as HTMLElement;
    const [mobile, desktop] = AFTER_PICTURE_TITLE.split(" ") as [string, string];
    expect(content.className).toContain(AFTER_LIVE_PICTURE_TITLE);
    expect(content.className).toContain(`${BAND}:${mobile}`);
    expect(content.className).toContain(`md:${BAND}:${desktop.replace("md:", "")}`);
    // The rule matches this DOM: the content follows an object band with a live picture.
    expect(
      content.matches(
        "header:is([data-variant=photo],[data-variant=object]):not(:has([data-title-picture-failed]))~*",
      ),
    ).toBe(true);
  });

  it("adds none after a plain title or a band whose picture failed", () => {
    const plain = render(<InfoPage title={<header data-variant="plain">T</header>}>x</InfoPage>);
    const sel =
      "header:is([data-variant=photo],[data-variant=object]):not(:has([data-title-picture-failed]))~*";
    expect((plain.container.firstElementChild?.lastElementChild as HTMLElement).matches(sel)).toBe(
      false,
    );
    plain.unmount();
    const failed = render(
      <InfoPage
        title={
          <header data-variant="photo">
            <span data-title-picture-failed />
          </header>
        }
      >
        x
      </InfoPage>,
    );
    expect((failed.container.firstElementChild?.lastElementChild as HTMLElement).matches(sel)).toBe(
      false,
    );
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
    // Centred, so the text shares an axis with the centred page title.
    expect(container.querySelector("section")?.className).toContain("mx-auto");
    rerender(
      <InfoSection title="A" layout="wide">
        Text
      </InfoSection>,
    );
    expect(container.innerHTML).not.toContain("max-w-[65ch]");
  });

  it("sets its heading in the prose scale, not the display scale", () => {
    render(<InfoSection title="Registration">Text</InfoSection>);
    const heading = screen.getByRole("heading", { level: 2, name: "Registration" });
    expect(heading.className).toContain("text-[1.375rem]");
    expect(heading.className).not.toContain("--text-title-section");
  });
});
