import type { ClientLaxAuctionsView } from "@/lib/admin/people/client-lax-auctions.vm";
import { EmptyState, KeyValueList, Section, StaffDate } from "@auction/staff-ui";

const when = (value: string | null) =>
  value ? <StaffDate value={value} withTime className="text-staff-fg" /> : null;

/**
 * "LAX Auctions" in the client page's side panel: when LAX Account first and last signed this
 * person in to LAX Auctions. Built like Organisations: a kit section with a list or empty state.
 * Renders nothing until recording has started.
 */
export function ClientLaxAuctionsSection({ view }: { view: ClientLaxAuctionsView }) {
  if (!view.visible) return null;

  return (
    <Section
      id="lax-auctions"
      title="LAX Auctions"
      description={
        <>
          Sign-ins through LAX Account, recorded from <StaffDate value={view.recordedFrom} />.
        </>
      }
      {...(view.state === "none" ? { bodyClassName: "p-0" } : {})}
    >
      {view.state === "none" ? (
        <EmptyState
          headingLevel="h3"
          title="No LAX Auctions sign-in"
          description="No sign-in since recording started."
        />
      ) : view.state === "joined_not_finished" ? (
        <KeyValueList
          items={[
            {
              label: "First signed in",
              value: (
                <>
                  Not yet
                  <span className="block text-staff-xs text-staff-muted">
                    They haven't finished signing in to LAX Auctions.
                  </span>
                </>
              ),
            },
          ]}
        />
      ) : (
        <KeyValueList
          items={[
            { label: "First signed in", value: when(view.firstSignedInAt) },
            { label: "Last signed in", value: when(view.lastSignedInAt) },
          ]}
        />
      )}
    </Section>
  );
}
