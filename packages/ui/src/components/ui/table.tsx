import * as React from "react";
import { cn } from "../../lib/utils.js";

type TableProps = React.HTMLAttributes<HTMLTableElement> & {
  /** When false, parent (e.g. DataTable) owns horizontal scroll. */
  scrollContainer?: boolean;
};

type CaptionElement = React.ReactElement<React.HTMLAttributes<HTMLTableCaptionElement>>;

function isCaption(child: React.ReactNode): child is CaptionElement {
  return React.isValidElement(child) && child.type === TableCaption;
}

/**
 * A table in a scroll container that a keyboard can reach (CSW-84): the wrapper is focusable, so
 * arrow keys scroll a wide table sideways in every browser, Safari included, and it is a named
 * region, read by the table's caption or its `aria-label`.
 */
const Table = React.forwardRef<HTMLTableElement, TableProps>(
  ({ className, scrollContainer = true, children, ...props }, ref) => {
    const generatedId = `${React.useId()}-caption`;
    const caption = React.Children.toArray(children).find(isCaption);
    // A caller's own caption id wins; otherwise the caption takes the generated one. The id is
    // set on the caption element here rather than through context, so the table stays usable
    // from a server component.
    const captionId = caption?.props.id ?? generatedId;
    const content =
      scrollContainer && caption && !caption.props.id
        ? React.Children.map(children, (child) =>
            isCaption(child) ? React.cloneElement(child, { id: captionId }) : child,
          )
        : children;
    const table = (
      <table ref={ref} className={cn("w-full caption-bottom text-sm", className)} {...props}>
        {content}
      </table>
    );
    if (!scrollContainer) return table;
    // The region and the table share one name on purpose, as they do with a caption (which names
    // the table natively): the region is what a keyboard lands on, and the table keeps its own
    // name for table navigation. Screen readers announce "Sales, region" then "Sales, table".
    const name = caption
      ? { "aria-labelledby": captionId }
      : props["aria-label"]
        ? { "aria-label": props["aria-label"] }
        : null;
    // A named section is a region landmark; without a name it would be an anonymous one.
    const Wrapper = name ? "section" : "div";
    return (
      <Wrapper
        // A scroll container takes focus so a keyboard can scroll it.
        tabIndex={0}
        {...name}
        className="relative w-full overflow-auto rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {table}
      </Wrapper>
    );
  },
);
Table.displayName = "Table";

const TableHeader = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <thead
    ref={ref}
    className={cn("[&_tr]:border-b border-outline-variant/15", className)}
    {...props}
  />
));
TableHeader.displayName = "TableHeader";

const TableBody = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <tbody ref={ref} className={cn("[&_tr:last-child]:border-0", className)} {...props} />
));
TableBody.displayName = "TableBody";

const TableFooter = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <tfoot
    ref={ref}
    className={cn(
      "border-t border-outline-variant/15 bg-surface-container-low font-medium",
      className,
    )}
    {...props}
  />
));
TableFooter.displayName = "TableFooter";

const TableRow = React.forwardRef<HTMLTableRowElement, React.HTMLAttributes<HTMLTableRowElement>>(
  ({ className, ...props }, ref) => (
    <tr
      ref={ref}
      className={cn(
        "border-b border-outline-variant/10 transition-colors hover:bg-surface-container-low/80 data-[state=selected]:bg-surface-container-low",
        className,
      )}
      {...props}
    />
  ),
);
TableRow.displayName = "TableRow";

const TableHead = React.forwardRef<
  HTMLTableCellElement,
  React.ThHTMLAttributes<HTMLTableCellElement>
>(({ className, ...props }, ref) => (
  <th
    ref={ref}
    data-slot="table-head"
    className={cn(
      "h-10 px-2 text-left align-middle font-medium text-on-surface-variant [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]",
      className,
    )}
    {...props}
  />
));
TableHead.displayName = "TableHead";

const TableCell = React.forwardRef<
  HTMLTableCellElement,
  React.TdHTMLAttributes<HTMLTableCellElement>
>(({ className, ...props }, ref) => (
  <td
    ref={ref}
    data-slot="table-cell"
    className={cn(
      "p-2 align-middle text-on-surface [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]",
      className,
    )}
    {...props}
  />
));
TableCell.displayName = "TableCell";

const TableCaption = React.forwardRef<
  HTMLTableCaptionElement,
  React.HTMLAttributes<HTMLTableCaptionElement>
>(({ className, ...props }, ref) => {
  return (
    <caption
      ref={ref}
      className={cn("mt-4 text-sm text-on-surface-variant", className)}
      {...props}
    />
  );
});
TableCaption.displayName = "TableCaption";

export { Table, TableHeader, TableBody, TableFooter, TableHead, TableRow, TableCell, TableCaption };
