import { PageCoverForm } from "@/components/admin/page-covers/page-cover-form";
import type { PageCoverPage } from "@/lib/admin/page-covers/page-cover-pages";
import { StaffReadOnly } from "@auction/staff-ui";
import type { AdminPageCover } from "@auction/types";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ set: vi.fn(), clear: vi.fn(), lookup: vi.fn() }));
vi.mock("@/lib/admin/page-covers/page-covers.actions", () => ({
  setPageCoverAction: (...args: unknown[]) => actions.set(...args),
  clearPageCoverAction: (...args: unknown[]) => actions.clear(...args),
  lookupCreditLotAction: (...args: unknown[]) => actions.lookup(...args),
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
  measure: null as (() => Promise<{ width: number; height: number }>) | null,
  /** When set, the file arrives only once this settles, as an upload in progress does. */
  gate: null as Promise<void> | null,
  /** Set when the form starts measuring a picture. */
  measureStarted: false,
  /** Starts of an upload the picture control accepted. */
  starts: 0,
}));
vi.mock("@/components/admin/media/staff-single-image", () => ({
  StaffSingleImage: ({
    value,
    onChange,
    noun,
    disabled,
  }: {
    value: string | null;
    onChange: (key: string | null) => void;
    noun: string;
    disabled?: boolean;
  }) => (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={async () => {
          upload.starts += 1;
          if (upload.gate) await upload.gate;
          onChange(upload.key);
        }}
      >
        {`Upload ${noun}`}
      </button>
      {value ? (
        <button type="button" onClick={() => onChange(null)}>
          {`Remove ${noun}`}
        </button>
      ) : null}
    </>
  ),
}));
vi.mock("@/components/admin/sale-cover/measure-picture", () => ({
  measurePicture: async () => {
    upload.measureStarted = true;
    return upload.measure ? upload.measure() : upload.size;
  },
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
  alt: null,
  updatedAt: "2026-12-11T10:00:00.000Z",
  updatedBy: "user-1",
};

const form = (props: Partial<Parameters<typeof PageCoverForm>[0]> = {}) =>
  render(<PageCoverForm page={sellPage} saved={null} {...props} />);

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
    actions.lookup.mockReset();
    actions.lookup.mockResolvedValue({
      ok: true,
      lot: { id: LOT, title: "Untitled (Blue)", lotNumber: 12, saleName: "Winter sale" },
    });
    router.push.mockReset();
    notify.success.mockReset();
    upload.key = "pages/new.jpg";
    upload.size = { width: 3000, height: 1500 };
    upload.measureStarted = false;
    upload.starts = 0;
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
    fireEvent.change(screen.getByRole("textbox", { name: /Picture description/ }), {
      target: { value: "A blue bowl" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save picture" }));
    await waitFor(() => expect(actions.set).toHaveBeenCalledTimes(1));
    expect(actions.set).toHaveBeenCalledWith("sell", {
      imageKey: "pages/new.jpg",
      focal: { x: 0.5, y: 0.5 },
      phoneCrop: null,
      look: "object",
      creditLotId: null,
      alt: "A blue bowl",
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

  it("shows which lot an entered ID is, once the lot is found", async () => {
    form({ saved });
    fireEvent.change(screen.getByRole("textbox", { name: /Credit lot/ }), {
      target: { value: `https://bid.example/admin/lots/${LOT}` },
    });
    expect(await screen.findByText("Lot 12 · Untitled (Blue) · Winter sale")).toBeVisible();
    expect(actions.lookup).toHaveBeenCalledWith(LOT);
    expect(screen.getByRole("textbox", { name: /Credit lot/ })).toHaveValue(LOT);
  });

  it("tells staff at once when the lot cannot be credited, without a save", async () => {
    actions.lookup.mockResolvedValue({
      ok: false,
      field: "creditLot",
      error: "Only a lot that has sold on LAX Bid can be credited. Choose a sold lot.",
    });
    form({ saved });
    fireEvent.change(screen.getByRole("textbox", { name: /Credit lot/ }), {
      target: { value: LOT },
    });
    expect(
      await screen.findByText(
        "Only a lot that has sold on LAX Bid can be credited. Choose a sold lot.",
      ),
    ).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("does not check the lot until the ID is complete", () => {
    form({ saved });
    fireEvent.change(screen.getByRole("textbox", { name: /Credit lot/ }), {
      target: { value: "6f1c1c34-6f1c" },
    });
    expect(actions.lookup).not.toHaveBeenCalled();
  });

  const saveCover = { ...saved, look: "object" as const, creditLotId: LOT, alt: "A blue bowl" };
  const lotBox = () => screen.getByRole("textbox", { name: /Credit lot/ });
  const descBox = () => screen.getByRole("textbox", { name: /Picture description/ });
  const removePicture = () =>
    fireEvent.click(screen.getByRole("button", { name: "Remove cover picture" }));

  it("clears the old credit lot and description when a picture is removed and another added", async () => {
    form({ saved: saveCover });
    expect(lotBox()).toHaveValue(LOT);
    removePicture();
    expect(lotBox()).toHaveValue(LOT);
    await chooseUpload();
    expect(lotBox()).toHaveValue("");
    expect(descBox()).toHaveValue("");
  });

  it("keeps a description typed between removing a picture and adding another", async () => {
    form({ saved: saveCover });
    removePicture();
    fireEvent.change(descBox(), { target: { value: "A green jug" } });
    await chooseUpload();
    expect(descBox()).toHaveValue("A green jug");
    expect(lotBox()).toHaveValue("");
  });

  it("keeps a credit lot entered between removing a picture and adding another", async () => {
    const other = "11111111-1111-4111-8111-111111111111";
    form({ saved: saveCover });
    removePicture();
    fireEvent.change(lotBox(), { target: { value: other } });
    await chooseUpload();
    expect(lotBox()).toHaveValue(other);
    expect(descBox()).toHaveValue("");
  });

  it("asks for a description of an object cover that credits no lot, and names the field", () => {
    form({ saved: { ...saved, look: "object", alt: "A blue bowl" } });
    fireEvent.change(screen.getByRole("textbox", { name: /Picture description/ }), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save picture" }));
    expect(screen.getAllByText("Describe the picture, or credit the lot it shows.")).toHaveLength(
      2,
    );
    expect(actions.set).not.toHaveBeenCalled();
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

  it("leaves out every button that edits when shown as a read-only view", () => {
    render(
      <StaffReadOnly>
        <PageCoverForm page={sellPage} saved={saved} />
      </StaffReadOnly>,
    );
    expect(screen.queryByRole("button", { name: "Save picture" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove picture" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
  });

  it("shows the picture, look and fields as values, with nothing to upload or choose", () => {
    render(
      <StaffReadOnly>
        <PageCoverForm page={sellPage} saved={{ ...saved, look: "object", alt: "A painting" }} />
      </StaffReadOnly>,
    );
    expect(screen.queryByRole("button", { name: "Upload cover picture" })).toBeNull();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.getByText("Object cover")).toBeVisible();
    expect(screen.queryByText(/Set the focal point on the subject/)).toBeNull();
    expect(screen.getByRole("textbox", { name: /Picture description/ })).toHaveAttribute(
      "readonly",
    );
  });

  it("names the lot a read-only view credits, with no wording that asks for action", async () => {
    render(
      <StaffReadOnly>
        <PageCoverForm
          page={sellPage}
          saved={{ ...saved, creditLotId: LOT, width: 1200, height: 600 }}
        />
      </StaffReadOnly>,
    );
    expect(await screen.findByText("Lot 12 · Untitled (Blue) · Winter sale")).toBeVisible();
    expect(actions.lookup).toHaveBeenCalledWith(LOT);
    expect(screen.queryByText(/paste its ID/)).toBeNull();
    expect(screen.queryByText(/choose a wider picture/)).toBeNull();
  });

  it("keeps a change made while a picture is measured", async () => {
    let finish: (size: { width: number; height: number }) => void = () => {};
    upload.measure = () =>
      new Promise((resolve) => {
        finish = resolve;
      });
    form();
    fireEvent.click(screen.getByRole("button", { name: "Upload cover picture" }));
    await waitFor(() => expect(upload.measureStarted).toBe(true));
    fireEvent.click(screen.getByRole("radio", { name: /Object cover/ }));
    finish({ width: 3000, height: 1500 });
    await screen.findByRole("group", { name: /cover picture/ });
    expect(screen.getByRole("radio", { name: /Object cover/ })).toBeChecked();
    upload.measure = null;
  });

  it("keeps a description typed while the picture uploads and is measured", async () => {
    let arrive: () => void = () => {};
    upload.gate = new Promise<void>((resolve) => {
      arrive = resolve;
    });
    let finish: (size: { width: number; height: number }) => void = () => {};
    upload.measure = () =>
      new Promise((resolve) => {
        finish = resolve;
      });
    form({ saved: saveCover });
    removePicture();
    fireEvent.click(screen.getByRole("button", { name: "Upload cover picture" }));
    fireEvent.change(descBox(), { target: { value: "A blue bowl, front" } });
    arrive();
    await waitFor(() => expect(upload.measureStarted).toBe(true));
    fireEvent.change(descBox(), { target: { value: "A blue bowl, side view" } });
    finish({ width: 3000, height: 1500 });
    await screen.findByRole("group", { name: /cover picture/ });
    expect(descBox()).toHaveValue("A blue bowl, side view");
    fireEvent.click(screen.getByRole("button", { name: "Save picture" }));
    await waitFor(() => expect(actions.set).toHaveBeenCalledTimes(1));
    expect(actions.set).toHaveBeenCalledWith(
      "sell",
      expect.objectContaining({ alt: "A blue bowl, side view" }),
    );
    upload.gate = null;
    upload.measure = null;
  });

  it("keeps typed text when two uploads overlap", async () => {
    let arrive: () => void = () => {};
    upload.gate = new Promise<void>((resolve) => {
      arrive = resolve;
    });
    form({ saved: saveCover });
    removePicture();
    const uploadButton = () => screen.getByRole("button", { name: "Upload cover picture" });
    fireEvent.click(uploadButton());
    fireEvent.change(descBox(), { target: { value: "A green jug" } });
    fireEvent.click(uploadButton());
    arrive();
    await screen.findByRole("group", { name: /cover picture/ });
    await waitFor(() => expect(upload.starts).toBe(2));
    await waitFor(() => expect(uploadButton()).toBeEnabled());
    expect(descBox()).toHaveValue("A green jug");
    expect(lotBox()).toHaveValue("");
    upload.gate = null;
  });

  it("Cancel goes back to the list without saving", () => {
    form({ saved });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(router.push).toHaveBeenCalledWith("/admin/settings/page-pictures");
    expect(actions.set).not.toHaveBeenCalled();
  });
});
