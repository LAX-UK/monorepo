import { AtgSaleroomLinkSection } from "@/components/admin/atg/atg-saleroom-link-section";
import { notify } from "@/lib/ui/notify";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const saveLink = vi.hoisted(() => vi.fn());
const refresh = vi.hoisted(() => vi.fn());

vi.mock("@/lib/actions/admin-atg", () => ({
  adminAtgSaleroomLinkAction: (...args: unknown[]) => saveLink(...args),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));
vi.mock("@/lib/ui/notify", () => ({ notify: { success: vi.fn(), error: vi.fn() } }));

const SALE_ID = "11111111-1111-4111-8111-111111111111";
const LINK = "https://www.the-saleroom.com/en-gb/auction-catalogues/lax/catalogue-1";

function show(saleroomUrl: string | null = null, canManage = true) {
  return render(
    <AtgSaleroomLinkSection saleId={SALE_ID} saleroomUrl={saleroomUrl} canManage={canManage} />,
  );
}

const box = () => screen.getByLabelText(/the-saleroom link/i);

describe("AtgSaleroomLinkSection", () => {
  beforeEach(() => {
    saveLink.mockReset();
    refresh.mockReset();
    saveLink.mockImplementation(async (_id: string, url: string) => ({
      ok: true,
      data: { saleroomUrl: url.trim() === "" ? null : url.trim() },
    }));
  });

  it("shows the saved address and offers no save until it changes", () => {
    show(LINK);
    expect(box()).toHaveValue(LINK);
    expect(screen.queryByRole("button", { name: /save link/i })).not.toBeInTheDocument();
  });

  it("saves a the-saleroom address and refreshes", async () => {
    show();
    fireEvent.change(box(), { target: { value: LINK } });
    fireEvent.click(screen.getByRole("button", { name: "Save link" }));
    await waitFor(() => expect(saveLink).toHaveBeenCalledWith(SALE_ID, LINK));
    await waitFor(() => expect(notify.success).toHaveBeenCalledWith("Link to the-saleroom saved"));
    expect(refresh).toHaveBeenCalled();
  });

  it("flags another address inline, without calling the server", () => {
    show();
    fireEvent.change(box(), { target: { value: "https://example.com/x" } });
    fireEvent.click(screen.getByRole("button", { name: "Save link" }));
    expect(
      screen.getByText(/Use a link that starts with https:\/\/www\.the-saleroom\.com\//),
    ).toBeVisible();
    expect(saveLink).not.toHaveBeenCalled();
  });

  it("removes the link when the box is emptied", async () => {
    show(LINK);
    fireEvent.change(box(), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Remove link" }));
    await waitFor(() => expect(saveLink).toHaveBeenCalledWith(SALE_ID, ""));
    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith("Link to the-saleroom removed"),
    );
  });

  it("shows a server refusal and keeps what was typed", async () => {
    saveLink.mockResolvedValue({ ok: false, error: "Sale not found" });
    show();
    fireEvent.change(box(), { target: { value: LINK } });
    fireEvent.click(screen.getByRole("button", { name: "Save link" }));
    expect(await screen.findByText("Sale not found")).toBeVisible();
    expect(box()).toHaveValue(LINK);
  });

  it("is read-only without permission to manage", () => {
    show(LINK, false);
    expect(box()).toHaveAttribute("readonly");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
