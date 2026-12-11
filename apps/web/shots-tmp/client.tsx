import { Toaster } from "@auction/ui/lax";
import { DismissibleNotice } from "@auction/ui/lax/dismissible-notice";
import { EmptyStateWithAction } from "@auction/ui/lax/empty-state-action";
import { buttonVariants } from "@auction/ui/lax/helpers";
import { Notice } from "@auction/ui/lax/notice";
import { notify } from "@auction/ui/lax/notify";
import { PageSkeleton, type PageSkeletonVariant } from "@auction/ui/lax/page-skeleton";
import { createRoot } from "react-dom/client";

const TONES = ["info", "success", "warning", "danger"] as const;
const VARIANTS: PageSkeletonVariant[] = ["grid", "table", "detail", "split", "dashboard"];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lax-16 font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Page({ density }: { density: "client" | "staff" }) {
  return (
    <div data-lax-density={density} className="mx-auto flex max-w-5xl flex-col gap-10 p-6">
      <h1 className="text-lax-20 font-semibold">Kit feedback ({density} density)</h1>

      <Section title="Notice: plain">
        {TONES.map((tone) => (
          <Notice key={tone} tone={tone} title={`A ${tone} notice names what changed`}>
            One line of detail says what to do next.
          </Notice>
        ))}
      </Section>

      <Section title="Notice: dismissible">
        {TONES.map((tone) => (
          <DismissibleNotice
            key={tone}
            tone={tone}
            title={`A dismissible ${tone} notice`}
            actions={
              <a href="/x" className={buttonVariants({ variant: "secondary", size: "sm" })}>
                View
              </a>
            }
          >
            One line of detail says what to do next.
          </DismissibleNotice>
        ))}
        <DismissibleNotice tone="info" title="Title only, no detail" />
        <DismissibleNotice tone="success" title="Saved" />
        <DismissibleNotice className="max-w-md" tone="info" title="A narrow one with a class" />
        <DismissibleNotice
          tone="warning"
          title="A long title that wraps onto a second line at a narrow width to check the close button sits at the top right"
        >
          And a long detail line that also wraps so the close button keeps its place beside the text
          instead of dropping below it.
        </DismissibleNotice>
      </Section>

      <Section title="Skeleton variants">
        {VARIANTS.map((variant) => (
          <div key={variant} className="rounded-lax-card border border-lax-line p-4">
            <p className="mb-3 text-lax-12 text-lax-muted">{variant}</p>
            <PageSkeleton variant={variant} toolbar={variant === "grid" || variant === "table"} />
          </div>
        ))}
      </Section>

      <Section title="EmptyStateWithAction: the page">
        <div className="rounded-lax-card border border-lax-line">
          <EmptyStateWithAction
            illustration="parcel"
            title="Your basket is empty"
            description="Browse the shop and add a work to start an order."
            action={{ label: "Browse the shop", href: "/shop" }}
          />
        </div>
      </Section>

      <Section title="EmptyStateWithAction: a section under a primary header action">
        <div className="rounded-lax-card border border-lax-line">
          <div className="flex items-center justify-between border-b border-lax-line px-5 py-3">
            <h3 className="text-lax-16 font-semibold">Documents</h3>
            <button type="button" className={buttonVariants({ variant: "primary" })}>
              Upload a document
            </button>
          </div>
          <EmptyStateWithAction
            context="section"
            size="compact"
            headingLevel="h3"
            illustration="ledger"
            title="No documents yet"
            description="Upload one to see it here."
            action={{ label: "Choose a file", onClick: () => {} }}
          />
        </div>
      </Section>
    </div>
  );
}

const density = (window as unknown as { __density: "client" | "staff" }).__density;
createRoot(document.getElementById("root") as HTMLElement).render(
  <>
    <Page density={density} />
    <Toaster density={density} />
  </>,
);
setTimeout(() => {
  notify.action("Lot 4 archived", {
    description: "It left the sale and the catalogue",
    onAction: () => {},
  });
  notify.error("Couldn't save the lot", {
    description: "Check your connection and try again",
    action: { label: "Try again", onClick: () => {} },
  });
}, 300);
