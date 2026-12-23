"use client";

import { Field } from "@auction/ui/lax";
import * as React from "react";
import { EntityMultiPicker } from "../forms/entity-multi-picker.js";
import { EntityPicker } from "../forms/entity-picker.js";
import { FileDropzone } from "../forms/file-dropzone.js";
import { DangerZone, DangerZoneAction, FormActions, FormSection } from "../forms/form-section.js";
import { StaffButton } from "../primitives/button.js";
import { OPTIONS } from "./kit-data.js";
import { KitSection, KitState } from "./kit-frame.js";

const noop = () => undefined;
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function Picker({ ...props }: Partial<React.ComponentProps<typeof EntityPicker>>) {
  const [value, setValue] = React.useState<string | null>(props.value ?? null);
  return (
    <EntityPicker
      aria-label="Client"
      placeholder="Choose a client"
      options={OPTIONS}
      {...props}
      value={value}
      onValueChange={(option) => setValue(option?.id ?? null)}
      className="max-w-sm"
    />
  );
}

export function SheetPickers() {
  const [many, setMany] = React.useState<string[]>(["a"]);
  return (
    <KitSection
      id="kit-pickers"
      title="Pickers"
      description="EntityPicker chooses one record by name; EntityMultiPicker chooses several."
    >
      <KitState label="Empty">
        <Picker />
      </KitState>
      <KitState label="Chosen">
        <Picker value="b" />
      </KitState>
      <KitState label="Invalid">
        <Picker invalid />
      </KitState>
      <KitState label="Disabled">
        <Picker value="a" disabled />
      </KitState>
      <KitState label="Searching the server (open to see)">
        <Picker
          options={[]}
          search={async () => {
            await wait(60_000);
            return [];
          }}
        />
      </KitState>
      <KitState label="Search failed (open to see)">
        <Picker
          options={[]}
          search={async () => {
            throw new Error("offline");
          }}
          searchErrorText="Clients could not be searched."
        />
      </KitState>
      <KitState label="Several, with chips">
        <div className="max-w-sm">
          <Field label="Clients" labelHidden>
            <EntityMultiPicker value={many} onValueChange={setMany} options={OPTIONS} />
          </Field>
        </div>
      </KitState>
      <KitState label="Several, disabled">
        <div className="max-w-sm">
          <Field label="Clients" labelHidden>
            <EntityMultiPicker value={["a"]} onValueChange={noop} options={OPTIONS} disabled />
          </Field>
        </div>
      </KitState>
    </KitSection>
  );
}

export function SheetDropzone() {
  return (
    <KitSection
      id="kit-dropzone"
      title="File dropzone"
      description="A drop area that is also a file picker."
    >
      <KitState label="Default">
        <FileDropzone
          onFiles={noop}
          accept="image/jpeg,image/png"
          label="Upload images"
          hint="JPEG or PNG, up to 20 MB"
        />
      </KitState>
      <KitState label="Any file">
        <FileDropzone
          onFiles={noop}
          accept="application/pdf"
          kind="file"
          label="Upload a statement"
          multiple
        />
      </KitState>
      <KitState label="Compact">
        <FileDropzone onFiles={noop} accept="image/png" label="Add more" compact />
      </KitState>
      <KitState label="Disabled">
        <FileDropzone onFiles={noop} accept="image/png" label="Upload images" disabled />
      </KitState>
    </KitSection>
  );
}

export function SheetFormSections() {
  return (
    <KitSection
      id="kit-form-section"
      title="Form section, actions and danger zone"
      description="Fields grouped by purpose, the form's actions, and irreversible actions kept apart."
    >
      <KitState label="Section">
        <FormSection title="Contact" description="Who we write to about this invoice.">
          <Picker />
        </FormSection>
      </KitState>
      <KitState label="Actions">
        <FormActions start={<StaffButton>Cancel</StaffButton>}>
          <StaffButton variant="primary">Save</StaffButton>
        </FormActions>
      </KitState>
      <KitState label="Danger zone">
        <DangerZone>
          <DangerZoneAction
            title="Void invoice"
            description="The buyer is no longer asked to pay."
            action={<StaffButton variant="danger">Void</StaffButton>}
          />
        </DangerZone>
      </KitState>
    </KitSection>
  );
}
