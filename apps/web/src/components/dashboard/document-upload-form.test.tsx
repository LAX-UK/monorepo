import { DocumentUploadForm } from "@/components/dashboard/document-upload-form";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const uploadFile = vi.fn();
vi.mock("@/hooks/use-upload-object-lifecycle", () => ({
  useUploadObjectLifecycle: () => ({ uploadFile }),
}));
vi.mock("@/lib/ui/notify", () => ({ notify: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/forms/document-upload-field", () => ({
  DocumentUploadField: ({ onFileSelected }: { onFileSelected: (file: File) => Promise<void> }) => (
    <button
      type="button"
      onClick={async () => {
        try {
          await onFileSelected(new File(["x"], "deed.pdf"));
        } catch {
          // The form shows the failure itself.
        }
      }}
    >
      Pick file
    </button>
  ),
}));

const kinds = ["deed", "invoice"] as const;

function renderForm(attach = vi.fn()) {
  render(
    <DocumentUploadForm
      entityKind="lot"
      entityId="lot-1"
      kinds={kinds}
      attach={attach}
      onAttached={vi.fn()}
    />,
  );
  return { attach };
}

describe("DocumentUploadForm", () => {
  beforeEach(() => uploadFile.mockReset());

  it("has a labelled type select and an optional label field", () => {
    renderForm();
    const type = screen.getByLabelText("Document type");
    expect(type.tagName).toBe("SELECT");
    expect(screen.getAllByRole("option")).toHaveLength(kinds.length);
    expect(screen.getByLabelText(/^Label/)).toHaveAttribute("placeholder", "e.g. Addendum A");
    expect(screen.getByText("Optional")).toBeInTheDocument();
  });

  it("shows a failed upload in a danger notice with a retry", async () => {
    uploadFile.mockResolvedValue({ uploadObjectId: "up-1" });
    renderForm(vi.fn().mockResolvedValue({ ok: false, error: "Upload refused" }));
    fireEvent.click(screen.getByRole("button", { name: "Pick file" }));
    const found = await screen.findByText("Upload refused");
    const notice = found.closest("[data-tone='danger']");
    expect(notice).not.toBeNull();
    expect(await screen.findByRole("button", { name: "Retry" })).toBeInTheDocument();
    // One announcement: the notice's own status role, not an enclosing live region.
    expect(notice?.closest("[aria-live]")).toBeNull();
  });

  it("attaches with the chosen type and trimmed label", async () => {
    uploadFile.mockResolvedValue({ uploadObjectId: "up-1" });
    const attach = vi.fn().mockResolvedValue({ ok: true, data: { id: "d" } });
    renderForm(attach);
    fireEvent.change(screen.getByLabelText("Document type"), { target: { value: "invoice" } });
    fireEvent.change(screen.getByLabelText(/^Label/), { target: { value: "  Addendum " } });
    fireEvent.click(screen.getByRole("button", { name: "Pick file" }));
    await waitFor(() =>
      expect(attach).toHaveBeenCalledWith({
        uploadObjectId: "up-1",
        kind: "invoice",
        label: "Addendum",
      }),
    );
  });
});
