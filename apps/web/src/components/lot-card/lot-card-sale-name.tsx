/** Which sale a lot is in, under its title: the sale's name and its dates ("Spring sale · 9–16 Apr 2026"). */
export function LotCardSaleName({ title, date }: { title: string; date?: string | undefined }) {
  return (
    <p
      data-testid="lot-card-sale-name"
      className="m-0 mt-1 line-clamp-2 font-body text-xs leading-4 text-on-surface-variant"
    >
      {title}
      {date ? <span className="whitespace-nowrap"> · {date}</span> : null}
    </p>
  );
}
