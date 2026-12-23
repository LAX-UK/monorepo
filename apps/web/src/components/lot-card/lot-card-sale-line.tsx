/** The muted line that names a lot's sale under its figures, for a list of lots from several sales. */
export function LotCardSaleLine({ title }: { title: string }) {
  return (
    <p className="m-0 mt-1 line-clamp-1 border-t border-outline-variant/40 pt-1.5 font-body text-xs leading-4 text-on-surface-variant">
      {title}
    </p>
  );
}
