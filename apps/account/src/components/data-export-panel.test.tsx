import { textOf as rawTextOf } from "@/test/text-of";
import type { SubjectExportProduct } from "@auction/identity-contracts";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DataExportPanel } from "./data-export-panel";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/server/application/data-export-actions.server", () => ({
  requestDataExportAction: vi.fn(),
  deleteDataExportCopyAction: vi.fn(),
}));

const textOf = (html: string) => rawTextOf(html).replaceAll("&#x27;", "'");

const FULL = "https://test.lax.bid/contact?intent=data-copy";
const ALL_PRODUCTS: SubjectExportProduct[] = ["account", "bid", "shop"];
const PRODUCTS = [
  { product: "account", name: "LAX Account", state: "done", label: "Done" },
  { product: "bid", name: "LAX Bid", state: "retrying", label: "Trying again" },
  { product: "shop", name: "LAX Shop and lax.art", state: "waiting", label: "Waiting" },
] as const;

const render = (
  vm: Parameters<typeof DataExportPanel>[0]["vm"],
  problem: Parameters<typeof DataExportPanel>[0]["problem"] = null,
) =>
  renderToStaticMarkup(
    <DataExportPanel
      vm={vm}
      fullCopyHref={FULL}
      contactHref="https://test.lax.bid/contact"
      retryHref="/account/privacy/download"
      resume={null}
      problem={problem}
    />,
  );

describe("DataExportPanel", () => {
  it("A offers one request and the always-present full-copy link", () => {
    const html = render({ kind: "ready_to_request", limited: null, included: ALL_PRODUCTS });
    const text = textOf(html);
    expect(text).toContain("LAX Account");
    expect(text).toContain("Request your data");
    expect(html).toContain(`href="${FULL}"`);
    expect(text).toContain("Request a full copy");
  });

  it("A lists only the products a copy covers here", () => {
    const text = textOf(
      render({ kind: "ready_to_request", limited: null, included: ["account", "bid"] }),
    );
    expect(text).toContain("LAX Account");
    expect(text).toContain("LAX Bid");
    expect(text).not.toContain("LAX Shop");
    expect(text).not.toContain("saved works");
  });

  it("names Bid's watched lots as Bid does, not as a watchlist (CSW-110)", () => {
    const text = textOf(
      render({ kind: "ready_to_request", limited: null, included: ALL_PRODUCTS }),
    );
    expect(text).toContain("watched lots");
    expect(text).not.toMatch(/watchlist/i);
  });

  it("C shows progress, disables a second request and says why", () => {
    const html = render({
      kind: "preparing",
      requestedAt: "today at 14:02",
      email: "ada@example.com",
      products: [...PRODUCTS],
      assembling: false,
    });
    const text = textOf(html);
    expect(text).toContain(
      "Requested today at 14:02. We'll email ada@example.com when it's ready.",
    );
    expect(text).toContain("One request at a time.");
    expect(html).toMatch(/<button[^>]*disabled/);
    expect(html).toContain(`href="${FULL}"`);
    expect(text).not.toContain("Putting your file together");
  });

  it("C shows the assembly step on its own once every product is done", () => {
    const done = PRODUCTS.map((p) => ({ ...p, state: "done", label: "Done" }));
    const text = textOf(
      render({
        kind: "preparing",
        requestedAt: "today at 14:02",
        email: null,
        products: done as never,
        assembling: true,
      }),
    );
    expect(text).toContain("Putting your file together");
  });

  it("D shows file, size and expiry, with download and delete", () => {
    const html = render({
      kind: "ready",
      exportId: "exp_1",
      fileName: "lax-data.zip",
      size: "38 MB",
      largeFile: true,
      preparedAt: "2 Nov 2026 at 14:03",
      availableUntil: "9 Nov 2026",
      downloads: "downloaded once",
    });
    const text = textOf(html);
    expect(text).toContain("lax-data.zip · 38 MB");
    expect(text).toContain("available until 9 Nov 2026 · downloaded once");
    expect(text).toContain("Large file. On mobile data it may take a while.");
    expect(text).toContain("Download");
    expect(text).toContain("Delete this copy");
  });

  it("D explains a download that did not start without losing the copy", () => {
    const html = render(
      {
        kind: "ready",
        exportId: "exp_1",
        fileName: "lax-data.zip",
        size: "2 MB",
        largeFile: false,
        preparedAt: "x",
        availableUntil: "y",
        downloads: "not downloaded yet",
      },
      "download_unavailable",
    );
    expect(textOf(html)).toContain("We couldn't start your download");
    expect(textOf(html)).not.toContain("Large file");
  });

  it("E shows the legal due date and the contact link", () => {
    const text = textOf(
      render({ kind: "delayed", dueOn: "2 December 2026", email: null, products: [...PRODUCTS] }),
    );
    expect(text).toContain("Taking longer than usual");
    expect(text).toContain("no later than 2 December 2026");
    expect(text).toContain("Trying again");
    expect(text).toContain("Contact us");
  });

  it("F says the copy is gone and offers a new one", () => {
    const text = textOf(
      render({ kind: "expired", message: "Your last copy expired.", limited: null }),
    );
    expect(text).toContain("Expired");
    expect(text).toContain("Request a new copy");
  });

  it("shows the date up front and no request button when at the limit", () => {
    const limited =
      "You've asked for the most copies we can prepare in 30 days. You can ask again from Fri 20 Nov 2026.";
    for (const vm of [
      { kind: "expired", message: "Your last copy expired.", limited },
      { kind: "ready_to_request", limited, included: ALL_PRODUCTS },
    ] as const) {
      const text = textOf(render(vm));
      expect(text).toContain("You can ask again from Fri 20 Nov 2026.");
      expect(text).not.toContain("Request a new copy");
      expect(text).not.toContain("Request your data");
    }
  });

  it("offers a retry, and no request or download, when Identity cannot be asked", () => {
    const html = render({ kind: "unavailable" });
    expect(textOf(html)).toContain("nothing has changed");
    expect(textOf(html)).not.toContain("Request your data");
    expect(html).toContain('href="/account/privacy/download"');
  });

  it("never uses an em dash", () => {
    for (const vm of [
      { kind: "ready_to_request", limited: null, included: ALL_PRODUCTS },
      { kind: "expired", message: "x", limited: null },
      { kind: "unavailable" },
    ] as const) {
      expect(render(vm)).not.toContain("—");
    }
  });
});
