// @vitest-environment jsdom
import type { AccountChromeState, LaxFamilyLinkVm } from "@auction/lax-ecosystem";
import { act } from "react";
import { type Root, createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/artworks",
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/lib/enquiry/art-general-enquiry-actions.server", () => ({
  sendArtGeneralEnquiry: vi.fn(),
}));

import { ArtHeaderClient } from "./art-header.client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const FAMILY = [
  { id: "art", label: "lax art", href: "https://lax.art", current: true },
] as LaxFamilyLinkVm[];

const SIGNED_IN: AccountChromeState = {
  kind: "authenticated",
  displayName: "Ada Lovelace",
  email: "ada@example.com",
  accountHref: "/account",
  logoutHref: "/logout",
};

beforeEach(() => {
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
    onchange: null,
  })) as typeof window.matchMedia;
});

let host: HTMLDivElement;
let root: Root;

async function openEnquire(account: AccountChromeState) {
  await act(async () =>
    root.render(
      <ArtHeaderClient
        account={account}
        productLinks={[]}
        familyLinks={FAMILY}
        headerNav={null}
        replyDot={false}
      />,
    ),
  );
  const enquire = [...host.querySelectorAll("button")].find((b) => b.textContent === "Enquire");
  expect(enquire).toBeDefined();
  await act(async () => enquire?.click());
  // The sheet body is loaded on demand.
  for (let wait = 0; wait < 100 && !document.querySelector("textarea"); wait++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
  }
}

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe("the header's Enquire sheet", () => {
  it("shows Sending as, with no name or email fields, when signed in on any page", async () => {
    await openEnquire(SIGNED_IN);
    const sending = document.querySelector("fieldset");
    expect(sending?.textContent).toContain("Sending as");
    expect(sending?.textContent).toContain("Ada Lovelace");
    expect(sending?.textContent).toContain("ada@example.com");
    expect(document.querySelector('input[type="email"]')).toBeNull();
    expect(document.querySelector('input[type="text"][name="name"]')).toBeNull();
  });

  it("shows the email alone, and still asks for a name, when the account has none", async () => {
    await openEnquire({ ...SIGNED_IN, displayName: "ada@example.com" });
    const sending = document.querySelector("fieldset");
    expect(sending?.textContent).toContain("ada@example.com");
    expect(sending?.textContent).not.toContain("·");
    expect(document.querySelector('input[name="name"]')).not.toBeNull();
  });
});
