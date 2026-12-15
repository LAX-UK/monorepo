import type * as React from "react";

/** One client pattern on the reference sheet: its name, what it is for, then its states. */
export function KitSection({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-labelledby={`${id}-title`}
      className="rounded-lax-card border border-lax-line bg-lax-surface"
    >
      <header className="border-b border-lax-line px-4 py-3 md:px-6 md:py-4">
        <h2 id={`${id}-title`} className="font-lax-display text-lax-18 font-semibold">
          {title}
        </h2>
        <p className="mt-1 max-w-[72ch] text-lax-14 text-lax-muted">{description}</p>
      </header>
      <div className="flex min-w-0 flex-col px-4 py-2 md:px-6">{children}</div>
    </section>
  );
}

/** One named state of a pattern. A closed trigger is labelled with "(open to see)". */
export function KitState({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-2 border-b border-lax-line py-4 last:border-b-0 lg:grid-cols-[168px_minmax(0,1fr)] lg:gap-6">
      <p className="text-lax-12 font-medium text-lax-muted">{label}</p>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** The label a closed overlay trigger carries on the sheet. */
export function openToSee(label: string): string {
  return `${label} (open to see)`;
}
