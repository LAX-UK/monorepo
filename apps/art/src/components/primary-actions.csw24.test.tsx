// @vitest-environment jsdom
import { type ReactNode, act } from "react";
import { type Root, createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@/lib/favorites/art-favorites-actions.server", () => ({
  followArtist: vi.fn(async () => ({ ok: true, active: true })),
  unfollowArtist: vi.fn(async () => ({ ok: true, active: false })),
}));
vi.mock("@/lib/enquiry/art-general-enquiry-actions.server", () => ({
  sendArtGeneralEnquiry: vi.fn(async () => ({ status: "idle" })),
}));

// The side sheet reads the viewport; jsdom has no matchMedia.
window.matchMedia ??= ((query: string) => ({
  matches: false,
  media: query,
  onchange: null,
  addEventListener: () => {},
  removeEventListener: () => {},
  addListener: () => {},
  removeListener: () => {},
  dispatchEvent: () => false,
})) as typeof window.matchMedia;

const { ArtArtistFollowButton } = await import("./favorites/art-artist-follow-button.client");
const { ArtGeneralEnquirySheet } = await import("./enquiry/art-general-enquiry-sheet.client");
const { ArtSellingRoutes } = await import("./editorial/art-selling-routes");

/** The kit primary: the flat ink fill, not the older `default` look (bg-primary with a shadow). */
function expectPrimary(el: HTMLElement) {
  expect(el.className).toContain("bg-lax-ink");
  expect(el.className).not.toContain("bg-primary");
  expect(el.className).not.toMatch(/(^|\s)shadow(\s|$)/);
}

let host: HTMLDivElement;
let root: Root;

async function render(node: ReactNode) {
  await act(async () => {
    root.render(node);
  });
}

const byTestId = (id: string) => host.querySelector(`[data-testid="${id}"]`) as HTMLElement;

describe("lax art primaries are one look (CSW-24)", () => {
  beforeEach(() => {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it("draws the following state of Follow as the primary", async () => {
    await render(
      <ArtArtistFollowButton
        slug="iris-calder"
        name="Iris Calder"
        initialFollowing
        auth={{ signedIn: true, loginHref: "/sign-in" }}
      />,
    );
    expectPrimary(byTestId("art-artist-follow"));
  });

  it("draws the general enquiry trigger as the primary by default", async () => {
    await render(
      <ArtGeneralEnquirySheet
        viewer={{ kind: "guest", loginHref: "/login", registerHref: "/register" }}
      />,
    );
    expectPrimary(byTestId("art-general-enquire-trigger"));
  });

  it("draws the first selling route as the primary and the second as secondary", async () => {
    await render(
      <ArtSellingRoutes
        routes={[
          {
            id: "collector",
            title: "Sell a work you own",
            description: "Consign it to a LAX auction.",
            action: { label: "Sell with LAX", href: "/sell", productName: "lax bid" },
          },
          {
            id: "artist",
            title: "Sell your own work",
            description: "Apply to join the gallery.",
            action: { label: "Apply", href: "/for-artists", productName: "lax art" },
          },
        ]}
      />,
    );
    const [first, second] = Array.from(host.querySelectorAll("a"));
    expectPrimary(first as HTMLElement);
    expect((second as HTMLElement).className).not.toContain("bg-lax-ink");
  });
});
