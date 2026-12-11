import { ErrorSummary, Field, TextArea, TextInput } from "@auction/ui/lax";
import { renderToStaticMarkup } from "react-dom/server";
import { MarketingFormErrorSummary } from "../../../packages/marketing-ui/src/marketing-form-error-summary";

const ERRORS = [
  { fieldId: "name", message: "Enter your full name" },
  { fieldId: "email", message: "Enter an email address in the format name@example.com" },
  { fieldId: "message", message: "Enter a message of at least 20 characters so we can help" },
];

function Form({ density }: { density: "client" | "staff" }) {
  return (
    <div data-lax-density={density} className="mx-auto flex max-w-xl flex-col gap-5 p-6 font-sans">
      <h1 className="text-lg font-semibold">
        {density === "client" ? "Enquiry form (client density)" : "Edit record (staff density)"}
      </h1>
      {density === "client" ? (
        <MarketingFormErrorSummary errors={ERRORS} focusKey={0} />
      ) : (
        <ErrorSummary errors={ERRORS} focusKey={0} />
      )}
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

export function page(): string {
  return renderToStaticMarkup(
    <>
      <Form density="client" />
      <hr />
      <Form density="staff" />
    </>,
  );
}
