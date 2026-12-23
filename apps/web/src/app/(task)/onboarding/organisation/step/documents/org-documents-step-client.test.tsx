import { OrgDocumentsStepClient } from "@/app/(task)/onboarding/organisation/step/documents/org-documents-step-client";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh, replace: vi.fn() }) }));
const actions = vi.hoisted(() => ({
  postOrgOnboardingDocumentAction: vi.fn(),
  postOrgOnboardingStepCompleteAction: vi.fn(),
  uploadObjectFile: vi.fn(),
}));
vi.mock("@/app/(task)/onboarding/organisation/onboarding-actions", () => ({
  postOrgOnboardingDocumentAction: actions.postOrgOnboardingDocumentAction,
  postOrgOnboardingStepCompleteAction: actions.postOrgOnboardingStepCompleteAction,
}));
vi.mock("@/hooks/use-upload-object-lifecycle", () => ({
  uploadObjectFile: actions.uploadObjectFile,
}));

const SLOTS = [
  { kind: "certificate_of_incorporation", title: "Certificate of incorporation", required: true },
  { kind: "other", title: "Other document", required: false },
] as never;

const renderStep = (uploaded: never[] = []) =>
  render(
    <OrgDocumentsStepClient
      entityId="le-1"
      fresh={false}
      subkind={"gallery" as never}
      slots={SLOTS}
      uploadedDocuments={uploaded}
    />,
  );

const pick = (container: HTMLElement, index: number, file: File) => {
  const inputs = container.querySelectorAll<HTMLInputElement>('input[type="file"]');
  fireEvent.change(inputs[index] as HTMLInputElement, { target: { files: [file] } });
};

describe("OrgDocumentsStepClient", () => {
  beforeEach(() => {
    for (const action of Object.values(actions)) action.mockReset();
    push.mockReset();
    refresh.mockReset();
  });

  it("labels the free-form document name with the same id and copy", () => {
    renderStep();
    const input = screen.getByLabelText(/Document label/);
    expect(input).toHaveAttribute("id", "otherLabel");
    expect(input).toHaveAttribute("placeholder", "e.g. Partnership agreement");
  });

  it("asks for a label before attaching an 'other' upload, and shows it on the label field", async () => {
    actions.uploadObjectFile.mockResolvedValue({ uploadObjectId: "up-1" });
    const { container } = renderStep();
    pick(container, 1, new File(["x"], "a.pdf", { type: "application/pdf" }));
    const error = await screen.findByText("Please enter a document label for this upload.");
    const input = screen.getByLabelText(/Document label/);
    expect(error).toHaveAttribute("id", "otherLabel-error");
    expect(error).toHaveAttribute("role", "alert");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAttribute("aria-describedby", "otherLabel-error");
    expect(actions.postOrgOnboardingDocumentAction).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: "Lease" } });
    expect(screen.queryByText("Please enter a document label for this upload.")).toBeNull();
  });

  it("refuses a file over 15MB without uploading it", async () => {
    const { container } = renderStep();
    const big = new File(["x"], "big.pdf", { type: "application/pdf" });
    Object.defineProperty(big, "size", { value: 16 * 1024 * 1024 });
    pick(container, 0, big);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "File is too large. Maximum size is 15MB.",
    );
    expect(actions.uploadObjectFile).not.toHaveBeenCalled();
  });

  it("attaches an uploaded file and refreshes the page", async () => {
    actions.uploadObjectFile.mockResolvedValue({ uploadObjectId: "up-1" });
    actions.postOrgOnboardingDocumentAction.mockResolvedValue({ ok: true });
    const { container } = renderStep();
    pick(container, 0, new File(["x"], "a.pdf", { type: "application/pdf" }));
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(actions.postOrgOnboardingDocumentAction).toHaveBeenCalledWith("le-1", {
      kind: "certificate_of_incorporation",
      uploadObjectId: "up-1",
    });
  });

  it("shows the server's reason when continuing is refused", async () => {
    actions.postOrgOnboardingStepCompleteAction.mockResolvedValue({
      ok: false,
      error: "Upload all required documents first.",
    });
    renderStep();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Upload all required documents first.",
    );
    expect(push).not.toHaveBeenCalled();
  });
});
