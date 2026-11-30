/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/artwork-interest.actions", () => ({ stopEditionAlert: vi.fn() }));
vi.mock("@/components/media/shop-media-image", () => ({ ShopMediaImage: () => null }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { ShopEditionAlertList } = await import("./shop-edition-alert-list");

afterEach(cleanup);

describe("ShopEditionAlertList", () => {
  it("dates each alert on London's calendar, whatever the browser's zone (CSW-100)", () => {
    render(
      <ShopEditionAlertList
        alerts={[
          {
            id: "6f9619ff-8b86-4d01-b42d-00cf4fc964ff",
            artworkSlug: "harbour",
            artworkTitle: "Harbour",
            artistName: "Ada Lane",
            imageUrl: null,
            // 23:30 UTC on 30 June is 00:30 on 1 July in London.
            createdAt: "2026-06-30T23:30:00.000Z",
          },
        ]}
      />,
    );
    expect(screen.getByText(/Asked on/)).toHaveTextContent("Ada Lane · Asked on 1 Jul 2026");
  });
});
