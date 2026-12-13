import type * as React from "react";

/** One staff component on the reference sheet: its name, what it is for, then its states. */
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
      className="rounded-staff-lg border border-staff-line bg-staff-surface"
    >
      <header className="border-b border-staff-line-subtle px-4 py-3 md:px-6 md:py-4">
        <h2 id={`${id}-title`} className="font-staff-display text-staff-lg font-semibold">
          {title}
        </h2>
        <p className="mt-1 max-w-[72ch] text-staff-sm text-staff-muted">{description}</p>
      </header>
      <div className="flex min-w-0 flex-col px-4 py-2 md:px-6">{children}</div>
    </section>
  );
}

/** One named state of a component, drawn at the staff density. */
export function KitState({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-2 border-b border-staff-line-subtle py-4 last:border-b-0 lg:grid-cols-[148px_minmax(0,1fr)] lg:gap-6">
      <p className="text-staff-xs font-medium text-staff-muted">{label}</p>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
