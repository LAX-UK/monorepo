// @vitest-environment jsdom
import type { ArtViewerState } from "@/lib/art-viewer-state";
import { act } from "react";
import { type Root, createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/enquiry/art-general-enquiry-actions.server", () => ({
  sendArtGeneralEnquiry: vi.fn(),
}));

import { ArtGeneralEnquiryPanel } from "./art-general-enquiry-panel";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SIGNED_IN: ArtViewerState = {
  kind: "authenticated",
  displayName: "Ada Lovelace",
  email: "ada@example.com",
  accountHref: "/account",
  logoutHref: "/logout",
};
const GUEST: ArtViewerState = { kind: "guest", loginHref: "/login", registerHref: "/register" };

beforeEach(() => {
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

async function openPanel(viewer: ArtViewerState) {
  await act(async () => root.render(<ArtGeneralEnquiryPanel viewer={viewer} />));
  const trigger = host.querySelector('[data-testid="art-general-enquire-trigger"]');
  await act(async () => (trigger as HTMLButtonElement).click());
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

describe("ArtGeneralEnquiryPanel", () => {
  it("shows Sending as, not the name and email fields, to a signed-in visitor", async () => {
    await openPanel(SIGNED_IN);
    const sending = document.querySelector("fieldset");
    expect(sending?.textContent).toContain("Sending as");
    expect(sending?.textContent).toContain("ada@example.com");
    expect(document.querySelector('input[type="email"]')).toBeNull();
    expect(document.querySelector('input[type="text"][name="name"]')).toBeNull();
  });

  it("asks a guest for their name and email", async () => {
    await openPanel(GUEST);
    expect(document.body.textContent).not.toContain("Sending as");
    expect(document.querySelector('input[type="email"][name="email"]')).not.toBeNull();
    expect(document.querySelector('input[name="name"]')).not.toBeNull();
  });
});
