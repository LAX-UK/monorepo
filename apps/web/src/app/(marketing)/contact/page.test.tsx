import { ContactForm } from "@/components/marketing/contact-form";
import type { AboutLot } from "@/lib/contact/contact-dispatcher";
import type { ReactElement, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const enquirableLot = vi.fn();
vi.mock("@/lib/contact/http-contact-dispatcher.server", () => ({
  httpContactDispatcher: { enquirableLot: (id: string) => enquirableLot(id) },
}));
vi.mock("@/components/marketing/contact-form", () => ({ ContactForm: () => null }));
vi.mock("next/link", () => ({ default: () => null }));

const { default: ContactPage } = await import("./page");

const lotId = "6f1c1c1e-8a53-4c0a-9d56-0c1f7d6b2a10";
const card: AboutLot = {
  lotId,
  lotNumber: 12,
  title: "Untitled (Blue)",
  artistName: "Jane Doe",
  saleTitle: "Modern and Post-War Art",
  picturePath: null,
};

/** The props the page gave the contact form, found by walking the element tree. */
function formProps(node: ReactNode): Record<string, unknown> | null {
  if (!node || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = formProps(child);
      if (found) return found;
    }
    return null;
  }
  const element = node as ReactElement<{ children?: ReactNode }>;
  if (element.type === ContactForm) return element.props as Record<string, unknown>;
  return formProps(element.props?.children);
}

async function render(search: { lot?: string }) {
  return formProps(await ContactPage({ searchParams: Promise.resolve(search) }));
}

describe("the contact page and ?lot=", () => {
  beforeEach(() => enquirableLot.mockReset());

  it("gives the form the lot the server loaded for an enquirable lot", async () => {
    enquirableLot.mockResolvedValue(card);

    expect(await render({ lot: lotId })).toMatchObject({ lot: card });
    expect(enquirableLot).toHaveBeenCalledWith(lotId);
  });

  it("gives the form no lot for an ineligible or unknown lot, in the same way, silently", async () => {
    enquirableLot.mockResolvedValue(null);

    expect(await render({ lot: lotId })).toMatchObject({ lot: null });
  });

  it("does not ask the API about a value that is not a lot id", async () => {
    expect(await render({ lot: "../../etc/passwd" })).toMatchObject({ lot: null });
    expect(enquirableLot).not.toHaveBeenCalled();
  });

  it("is the plain form when no lot is named", async () => {
    expect(await render({})).toMatchObject({ lot: null });
    expect(enquirableLot).not.toHaveBeenCalled();
  });
});
