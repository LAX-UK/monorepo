"use client";

import { Check, ChevronsUpDown } from "lucide-react";
import { cn } from "../lib/cn.js";
import {
  StaffMenu,
  StaffMenuContent,
  StaffMenuItem,
  StaffMenuLabel,
  StaffMenuTrigger,
} from "../primitives/menu.js";
import { StaffMark } from "./staff-mark.js";
import type { StaffProduct } from "./types.js";

/** Where the mark and name appear: each has its own mark height and name size. */
const MARK_SIZES = {
  sidebar: { mark: 18, name: "text-staff-sm", reveal: true },
  rail: { mark: 14, name: null, reveal: false },
  bar: { mark: 15, name: "text-staff-sm", reveal: false },
} as const;

export type ProductMarkSize = keyof typeof MARK_SIZES;

/**
 * The tool's identity: its own mark (Bid's for Bid admin, the plain LAX mark for lax admin), a hairline, then the tool's name in plain ink. The
 * collapsed rail shows the mark alone. Its accessible name is the tool's full name ("Bid admin"),
 * whatever the visible words are.
 */
export function ProductMark({
  product,
  size = "sidebar",
  className,
}: {
  product: StaffProduct;
  size?: ProductMarkSize;
  className?: string | undefined;
}) {
  const { mark, name, reveal } = MARK_SIZES[size];
  // The sidebar's words fade in when the nav widens; the phone bar's never do.
  const revealAttr = reveal ? { "data-staff-nav-reveal": "" } : {};
  return (
    <span className={cn("flex min-w-0 items-center gap-2.5", className)}>
      <span className="sr-only">{product.name}</span>
      <StaffMark mark={product.mark} height={mark} />
      {name ? (
        <>
          <span aria-hidden {...revealAttr} className="h-4 w-px shrink-0 bg-staff-line" />
          <span
            aria-hidden
            {...revealAttr}
            className={cn("min-w-0 truncate font-staff-display font-semibold text-staff-fg", name)}
          >
            {product.markName}
          </span>
        </>
      ) : null}
    </span>
  );
}

/**
 * Which staff tool you are in, and the way to the other. Each tool keeps its own pages and
 * permissions; the switcher lists only the tools this person can open, and is a plain heading
 * when there is just one.
 */
export function ProductSwitcher({
  current,
  products,
  collapsed = false,
}: {
  current: StaffProduct;
  products: readonly StaffProduct[];
  collapsed?: boolean;
}) {
  const label = (
    <ProductMark
      product={current}
      size={collapsed ? "rail" : "sidebar"}
      className={collapsed ? undefined : "flex-1"}
    />
  );
  if (products.length <= 1) {
    return (
      <div
        className={cn(
          "flex h-control-sm items-center gap-2.5 px-2",
          collapsed && "justify-center px-0",
        )}
      >
        {label}
      </div>
    );
  }
  return (
    <StaffMenu>
      <StaffMenuTrigger
        aria-label={`${current.name}. Switch staff tool`}
        className={cn(
          "staff-focus flex h-control-sm w-full items-center gap-2.5 rounded-staff-sm px-2 transition-colors",
          "hover:bg-staff-hover data-[state=open]:bg-staff-pressed",
          collapsed && "justify-center px-0",
        )}
      >
        {label}
        {collapsed ? null : (
          <ChevronsUpDown
            aria-hidden
            data-staff-nav-reveal=""
            className="size-4 text-staff-subtle"
          />
        )}
      </StaffMenuTrigger>
      <StaffMenuContent align="start" className="w-72">
        <StaffMenuLabel>Staff tools</StaffMenuLabel>
        {products.map((product) => {
          const active = product.id === current.id;
          return (
            <StaffMenuItem key={product.id} asChild className="items-start py-2">
              <a href={product.href} {...(active ? { "aria-current": "page" as const } : {})}>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <ProductMark product={product} />
                  <span className="text-staff-xs text-staff-muted">{product.description}</span>
                </span>
                {active ? <Check aria-hidden className="mt-0.5 text-staff-fg" /> : null}
              </a>
            </StaffMenuItem>
          );
        })}
      </StaffMenuContent>
    </StaffMenu>
  );
}
