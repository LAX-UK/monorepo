"use client";

import { Field } from "@auction/ui/lax/field";
import { FieldRow } from "@auction/ui/lax/field-row";
import { RadioGroup } from "@auction/ui/lax/radio-group";
import { RadioOption } from "@auction/ui/lax/radio-option";
import { SheetSection } from "./sheet-frame";

const DELIVERY = [
  { value: "collect", label: "Collect from the gallery", description: "Mon to Fri, 10am to 7pm." },
  { value: "courier", label: "Insured courier", description: "Delivered in 3 to 5 working days." },
  { value: "post", label: "Standard post" },
] as const;

function DeliveryOptions({ disabledValue }: { disabledValue?: string }) {
  return DELIVERY.map((option) => (
    <RadioOption
      key={option.value}
      value={option.value}
      label={option.label}
      disabled={option.value === disabledValue}
      {...("description" in option ? { description: option.description } : {})}
    />
  ));
}

export function SheetChoices() {
  return (
    <SheetSection
      id="radio-group"
      title="Radio group"
      description="Choose one. The circle is the checkbox's size (16px, 20px for clients), edge, focus ring and disabled look; it fills with an ink edge and dot when chosen. One tab stop; the arrow keys move the choice. A label and a short description read together, an error names what to do, and a disabled option stays readable."
    >
      {() => (
        <div className="flex flex-col gap-6">
          <FieldRow from="lg" gap={6}>
            <Field label="Delivery" description="How the work reaches you.">
              <RadioGroup defaultValue="courier">
                <DeliveryOptions />
              </RadioGroup>
            </Field>
            <Field label="Delivery" error="Choose how the work reaches you">
              <RadioGroup>
                <DeliveryOptions />
              </RadioGroup>
            </Field>
            <Field label="Delivery, one unavailable">
              <RadioGroup defaultValue="collect">
                <DeliveryOptions disabledValue="post" />
              </RadioGroup>
            </Field>
            <Field label="Delivery, locked" disabled>
              <RadioGroup defaultValue="courier">
                <DeliveryOptions />
              </RadioGroup>
            </Field>
          </FieldRow>
          <Field label="Horizontal">
            <RadioGroup layout="horizontal" defaultValue="light">
              <RadioOption value="light" label="Light" />
              <RadioOption value="dark" label="Dark" />
              <RadioOption value="system" label="Match my device" />
            </RadioGroup>
          </Field>
        </div>
      )}
    </SheetSection>
  );
}
