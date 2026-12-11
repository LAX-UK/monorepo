import { ErrorSummary, Field, FieldRow, PasswordInput, TextArea, TextInput } from "@auction/ui/lax";
import { createRoot } from "react-dom/client";
import { FormErrorSummary } from "../../../packages/staff-ui/src/forms/form-section";
import { StaffFormDialog } from "../../../packages/staff-ui/src/panels/staff-form-dialog";

const ERRORS = [
  { fieldId: "name", message: "Enter your full name" },
  { fieldId: "email", message: "Enter an email address in the format name@example.com" },
  { fieldId: "message", message: "Enter a message of at least 20 characters so we can help" },
];

function KitForm({ density }: { density: "client" | "staff" }) {
  return (
    <div data-lax-density={density} className="mx-auto flex max-w-xl flex-col gap-5 p-6">
      <h1 className="text-lg font-semibold">
        {density === "client" ? "Kit form (client density)" : "Kit form (staff density)"}
      </h1>
      <ErrorSummary errors={ERRORS} focusKey={0} />
      <Field label="Full name" id="name" error={ERRORS[0]?.message}>
        <TextInput defaultValue="" />
      </Field>
      <Field label="Email" id="email" error={ERRORS[1]?.message}>
        <TextInput defaultValue="not-an-email" />
      </Field>
      <Field label="Message" id="message" error={ERRORS[2]?.message}>
        <TextArea defaultValue="Hi" />
      </Field>
      <Field label="Phone" id="phone" optional>
        <TextInput defaultValue="" />
      </Field>
      <ErrorSummary
        errors={[
          {
            fieldId: "x",
            message:
              "A single long message that wraps onto a second line to check the left edge and the underline when the text is long enough to wrap at a narrow width",
          },
        ]}
        focusKey={0}
      />
    </div>
  );
}

function Dialog() {
  return (
    <div data-lax-density="staff">
      <StaffFormDialog
        open
        onOpenChange={() => {}}
        title="Add an edition run"
        description="Prints are numbered in the order they are added."
        submitLabel="Add the run"
        pending={false}
        onSubmit={() => {}}
      >
        <FormErrorSummary errors={ERRORS} focusKey={1} />
        <Field label="Run name" id="name" error={ERRORS[0]?.message}>
          <TextInput defaultValue="" />
        </Field>
        <Field label="Contact email" id="email" error={ERRORS[1]?.message}>
          <TextInput defaultValue="not-an-email" />
        </Field>
        <Field label="Notes" id="message" error={ERRORS[2]?.message}>
          <TextArea defaultValue="Hi" />
        </Field>
        <FieldRow>
          <Field label="Reference" id="ref" error="Enter a reference">
            <TextInput defaultValue="" />
          </Field>
          <Field label="Edition size" id="size">
            <TextInput defaultValue="10" />
          </Field>
        </FieldRow>
        <Field label="Password" id="pw" error="Enter a password of at least 12 characters">
          <PasswordInput defaultValue="short" />
        </Field>
      </StaffFormDialog>
    </div>
  );
}

const root = document.getElementById("root");
if (root) {
  const view = location.hash.slice(1);
  createRoot(root).render(
    view === "dialog" ? (
      <Dialog />
    ) : (
      <>
        <KitForm density="client" />
        <hr />
        <KitForm density="staff" />
      </>
    ),
  );
}
