import type { LotPageViewer } from "@/lib/lot-page/lot-page-viewer";
import {
  LotPageViewerProvider,
  useLotPageViewerOptional,
  useLotPageViewerResolved,
} from "@/lib/lot-page/lot-page-viewer-context";
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const fetchLotPageViewer = vi.fn();
vi.mock("@/lib/lot-page/fetch-lot-page-viewer.client", () => ({
  fetchLotPageViewer: (lotId: string) => fetchLotPageViewer(lotId),
}));

const SIGNED_OUT = { isAuthenticated: false } as LotPageViewer;
const SIGNED_IN = { isAuthenticated: true } as LotPageViewer;

function Probe() {
  const viewer = useLotPageViewerOptional();
  const resolved = useLotPageViewerResolved();
  return (
    <p data-testid="probe">
      {resolved ? "resolved" : "waiting"}:{viewer?.isAuthenticated ? "in" : "out"}
    </p>
  );
}

function mount() {
  render(
    <LotPageViewerProvider lotId="lot-1" signedOut={SIGNED_OUT}>
      <Probe />
    </LotPageViewerProvider>,
  );
}

afterEach(() => fetchLotPageViewer.mockReset());

describe("LotPageViewerProvider", () => {
  it("is not resolved until /me answers, then carries the signed-in viewer", async () => {
    const pending = { answer: (_viewer: LotPageViewer) => {} };
    fetchLotPageViewer.mockReturnValue(
      new Promise<LotPageViewer>((resolve) => {
        pending.answer = resolve;
      }),
    );
    mount();
    expect(screen.getByTestId("probe")).toHaveTextContent("waiting:out");
    pending.answer(SIGNED_IN);
    await waitFor(() => expect(screen.getByTestId("probe")).toHaveTextContent("resolved:in"));
  });

  it("resolves as signed out when /me cannot be read", async () => {
    fetchLotPageViewer.mockRejectedValue(new Error("offline"));
    mount();
    await waitFor(() => expect(screen.getByTestId("probe")).toHaveTextContent("resolved:out"));
  });

  it("resolves as signed out for a signed-out visitor", async () => {
    fetchLotPageViewer.mockResolvedValue(null);
    mount();
    await waitFor(() => expect(screen.getByTestId("probe")).toHaveTextContent("resolved:out"));
  });
});
