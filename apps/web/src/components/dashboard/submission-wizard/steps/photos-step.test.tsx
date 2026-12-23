import type { StepProps } from "@/components/dashboard/submission-wizard/step-props";
import { Form } from "@auction/ui/components/form";
import { render, screen } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { describe, expect, it, vi } from "vitest";
import { PhotosStep } from "./photos-step";

vi.mock("@/components/forms/image-gallery-manager", () => ({
  ImageGalleryManager: () => <div data-testid="gallery" />,
}));

function Harness({ images }: { images: string[] }) {
  const form = useForm({ defaultValues: { images } }) as unknown as StepProps["form"];
  return (
    <Form {...form}>
      <PhotosStep form={form} isSubmitting={false} />
    </Form>
  );
}

describe("PhotosStep", () => {
  it("counts the photos in a neutral status badge, with a nudge under three", () => {
    render(<Harness images={["a"]} />);
    const badge = screen.getByText(/1 \/ 20/);
    expect(badge.closest("[data-tone]")).toHaveAttribute("data-tone", "neutral");
    expect(badge.textContent).toContain("3+ recommended");
  });

  it("drops the nudge once there are three", () => {
    render(<Harness images={["a", "b", "c"]} />);
    expect(screen.getByText(/3 \/ 20/).textContent).not.toContain("recommended");
  });
});
