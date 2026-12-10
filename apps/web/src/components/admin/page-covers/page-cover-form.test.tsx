import { PageCoverForm } from "@/components/admin/page-covers/page-cover-form";
import type { PageCoverPage } from "@/lib/admin/page-covers/page-cover-pages";
import type { AdminPageCover } from "@auction/types";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ set: vi.fn(), clear: vi.fn() }));
vi.mock("@/lib/admin/page-covers/page-covers.actions", () => ({
  setPageCoverAction: (...args: unknown[]) => actions.set(...args),
  clearPageCoverAction: (...args: unknown[]) => actions.clear(...args),
}));

const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const notify = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn() }));
vi.mock("@/lib/ui/notify", () => ({ notify }));

vi.mock("@/components/admin/form-dirty-guard", () => ({
  FormDirtyGuard: ({ isDirty }: { isDirty: boolean }) => (
    <span data-testid="guard" data-dirty={String(isDirty)} />
  ),
}));

const upload = vi.hoisted(() => ({
  key: "pages/new.jpg",
  size: { width: 3000, height: 1500 } as { width: number; height: number } | null,
}));
vi.mock("@/components/admin/media/staff-single-image", () => ({
  StaffSingleImage: ({
    onChange,
    noun,
    disabled,
  }: { onChange: (key: string | null) => void; noun: string; disabled?: boolean }) => (
    <button type="button" disabled={disabled} onClick={() => onChange(upload.key)}>
      {`Upload ${noun}`}
    </button>
  ),
}));
vi.mock("@/components/admin/sale-cover/measure-picture", () => ({
  measurePicture: async () => upload.size,
}));
vi.mock("@/components/admin/sale-cover/focal-keep-editor", () => ({
  FocalKeepEditor: ({ label }: { label: string }) => <div role="group" aria-label={label} />,
}));

const LOT = "6f1c1c34-6f1c-4c34-8f1c-6f1c1c346f1c";

const sellPage: PageCoverPage = {
  key: "sell",
  label: "Sell",
  title: "Sell with LAX Bid",
  path: "/sell",
  automatic: "the latest sold lot with a picture",
};

const saved: AdminPageCover = {
  pageKey: "sell",
  imageKey: "pages/sell.jpg",
  width: 3000,
  height: 1500,
  focal: { x: 0.4, y: 0.5 },
  phoneCrop: null,
  look: "photo",
  creditLotId: null,
  updatedAt: "2026-12-11T10:00:00.000Z",
  updatedBy: "user-1",
};

const form = (props: Partial<Parameters<typeof PageCoverForm>[0]> = {}) =>
  render(<PageCoverForm page={sellPage} saved={null} canEdit {...props} />);

const chooseUpload = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Upload cover picture" }));
  await screen.findByRole("group", { name: /cover picture/ });
};

describe("PageCoverForm", () => {
  afterEach(cleanup);
  beforeEach(() => {
    actions.set.mockReset();
    actions.set.mockResolvedValue({ ok: true });
    actions.clear.mockReset();
    actions.clear.mockResolvedValue({ ok: true });
    router.push.mockReset();
    notify.success.mockReset();
    upload.key = "pages/new.jpg";
    upload.size = { width: 3000, height: 1500 };
  });

  it("starts empty for a page with no picture, with nothing to save and no remove", () => {
    form();
    expect(screen.getByRole("button", { name: "Upload cover picture" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Save picture" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Remove picture" })).toBeNull();
    expect(screen.getByTestId("guard").getAttribute("data-dirty")).toBe("false");
  });

  it("saves a new picture with its framing and look, then returns to the list", async () => {
    form();
    await chooseUpload();
    expect(screen.getByTestId("guard").getAttribute("data-dirty")).toBe("true");
    fireEvent.click(screen.getByRole("radio", { name: /Object cover/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save picture" }));
    await waitFor(() => expect(actions.set).toHaveBeenCalledTimes(1));
    expect(actions.set).toHaveBeenCalledWith("sell", {
      imageKey: "pages/new.jpg",
      focal: { x: 0.5, y: 0.5 },
      phoneCrop: null,
      look: "object",
      creditLotId: null,
    });
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/admin/settings/page-pictures"));
    expect(notify.success).toHaveBeenCalledWith("Sell picture saved");
  });

  it("will not save a chosen picture's page until something has changed", () => {
    form({ saved });
    expect(screen.getByRole("button", { name: "Save picture" })).toBeDisabled();
    expect(screen.getByTestId("guard").getAttribute("data-dirty")).toBe("false");
  });

  it("warns about a picture under 2000px wide and offers the object cover", async () => {
    upload.size = { width: 1600, height: 900 };
    form();
    await chooseUpload();
    expect(screen.getByText("This picture is narrow for a photo cover")).toBeVisible();
    expect(screen.getByText(/1600px wide/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Use the object cover" }));
    await waitFor(() =>
      expect(screen.queryByText("This picture is narrow for a photo cover")).toBeNull(),
    );
    expect(screen.getByRole("radio", { name: /Object cover/ })).toBeChecked();
  });

  it("does not warn about a wide picture", async () => {
    form();
    await chooseUpload();
    expect(screen.queryByText("This picture is narrow for a photo cover")).toBeNull();
  });

  it("warns when the page title is long", () => {
    form({
      page: { ...sellPage, title: "Selling your collection privately with a trusted specialist" },
    });
    expect(screen.getByText("The page title is long")).toBeVisible();
    expect(screen.getByText(/lines on a desktop \(the most is 2\)/)).toBeVisible();
  });

  it("shows no title warning for a short title", () => {
    form();
    expect(screen.queryByText("The page title is long")).toBeNull();
  });

  it("shows a summary and inline errors for a missing picture and a bad credit lot", () => {
    form();
    fireEvent.change(screen.getByRole("textbox", { name: /Credit lot/ }), {
      target: { value: "lot 12" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save picture" }));
    const summary = screen.getByRole("alert");
    expect(within(summary).getByText("There is a problem")).toBeInTheDocument();
    expect(within(summary).getByText("Choose a picture for this page.")).toBeInTheDocument();
    expect(
      within(summary).getByText("Enter the lot's ID as it appears in its admin address."),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Choose a picture for this page.")).toHaveLength(2);
    expect(actions.set).not.toHaveBeenCalled();
  });

  it("puts a server refusal of the credit lot on its field and stays on the form", async () => {
    actions.set.mockResolvedValue({
      ok: false,
      field: "creditLot",
      error: "That lot was not found. Check its ID.",
    });
    form({ saved });
    fireEvent.change(screen.getByRole("textbox", { name: /Credit lot/ }), {
      target: { value: LOT },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save picture" }));
    await waitFor(() =>
      expect(screen.getAllByText("That lot was not found. Check its ID.").length).toBe(2),
    );
    expect(router.push).not.toHaveBeenCalled();
  });

  it("keeps a failure to save on the form", async () => {
    actions.set.mockResolvedValue({ ok: false, error: "We couldn't save the picture. Try again." });
    form();
    await chooseUpload();
    fireEvent.click(screen.getByRole("button", { name: "Save picture" }));
    expect(await screen.findByText("The picture did not change")).toBeVisible();
    expect(screen.getByText("We couldn't save the picture. Try again.")).toBeVisible();
    expect(notify.success).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("removes a picture only after confirming", async () => {
    form({ saved });
    fireEvent.click(screen.getByRole("button", { name: "Remove picture" }));
    expect(actions.clear).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Remove the Sell picture?")).toBeVisible();
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove picture" }));
    await waitFor(() => expect(actions.clear).toHaveBeenCalledWith("sell"));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/admin/settings/page-pictures"));
    expect(notify.success).toHaveBeenCalledWith("Sell picture removed");
  });

  it("is read-only for staff who cannot edit: the picture shows and nothing can change", () => {
    form({ saved, canEdit: false });
    expect(screen.queryByRole("button", { name: "Save picture" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove picture" })).toBeNull();
    expect(screen.getByRole("button", { name: "Upload cover picture" })).toBeDisabled();
    expect(screen.getByText(/Only catalogue editors can choose/)).toBeVisible();
  });

  it("Cancel goes back to the list without saving", () => {
    form({ saved });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(router.push).toHaveBeenCalledWith("/admin/settings/page-pictures");
    expect(actions.set).not.toHaveBeenCalled();
  });
});
