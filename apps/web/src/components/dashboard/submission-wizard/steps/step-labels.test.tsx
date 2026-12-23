import { EMPTY_SUBMISSION_FORM_VALUES } from "@/lib/forms/submission/item-submission-form-defaults";
import { Form } from "@auction/ui/components/form";
import type { ItemSubmissionFormValues } from "@auction/validators";
import { render } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { describe, expect, it } from "vitest";
import { BasicsStep } from "./basics-step";
import { DetailsStep } from "./details-step";
import { PricingStep } from "./pricing-step";
import { ProvenanceStep } from "./provenance-step";

type Step = typeof DetailsStep;

function Harness({ step: StepComponent }: { step: Step }) {
  const form = useForm<ItemSubmissionFormValues>({
    defaultValues: {
      ...EMPTY_SUBMISSION_FORM_VALUES,
      provenance: [{ period: "", note: "" }],
      exhibitions: [{ year: "", venue: "", note: "" }],
    },
  });
  return (
    <Form {...form}>
      <StepComponent form={form} isSubmitting={false} />
    </Form>
  );
}

const STEPS = [
  ["basics", (props: Parameters<Step>[0]) => <BasicsStep {...props} categories={[]} />],
  ["details", DetailsStep],
  ["pricing", PricingStep],
  ["provenance", ProvenanceStep],
] as const;

describe("submission form fields", () => {
  // iOS zooms on focus when a field's text is under 16px (CSW-2). The kit's `Input` and
  // `Textarea` step from 16px on phones to 14px at md; a local `text-sm` or `text-xs` would pin
  // the field to the small size on phones.
  it.each(STEPS)("the %s step's text fields keep the kit's 16px phone size", (_name, step) => {
    const { container } = render(<Harness step={step} />);
    const fields = container.querySelectorAll(
      "input:not([type='checkbox']):not([type='radio']):not([type='hidden']), textarea",
    );
    expect(fields.length).toBeGreaterThan(0);
    for (const field of fields) {
      const classes = field.className.split(/\s+/);
      const name = field.getAttribute("name") ?? field.id;
      expect(classes, name).not.toContain("text-sm");
      expect(classes, name).not.toContain("text-xs");
      expect(field.className, name).not.toMatch(/(^|\s)text-\[(1[0-5]|[0-9])px\]/);
    }
  });
});

describe("submission form labels", () => {
  it.each(STEPS)("the %s step labels are sentence case at 12px or more", (_name, step) => {
    const { container } = render(<Harness step={step} />);
    const labels = container.querySelectorAll("label");
    expect(labels.length).toBeGreaterThan(0);
    for (const label of labels) {
      expect(label.className).not.toMatch(/uppercase|tracking-/);
      expect(label.className).not.toMatch(/text-\[(9|10|11)px\]|text-label-1/);
      expect(label.querySelector("[class*='uppercase']")).toBeNull();
    }
    for (const caption of container.querySelectorAll("[class*='uppercase']")) {
      throw new Error(`all-caps text: ${caption.textContent}`);
    }
  });
});
