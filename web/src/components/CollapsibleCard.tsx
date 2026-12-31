import { ChevronRight } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/Card";
import { cn } from "@/lib/utils";

type BaseProps = {
  title?: ReactNode | undefined;
  // Editable title rendered in the header instead of plain text. Interactive
  // content cannot live inside the header button, so supplying this swaps the
  // whole row for a div with the chevron as its own toggle button.
  titleField?: ReactNode | undefined;
  toggleLabel?: string | undefined;
  meta?: ReactNode | undefined;
  description?: ReactNode | undefined;
  action?: ReactNode | undefined;
  defaultOpen?: boolean | (() => boolean);
  /** When false the card is a static panel: no toggle, no chevron, body always shown. */
  collapsible?: boolean;
  /** Drop the card chrome (border, radius, background) for flat side panels. */
  flat?: boolean;
  children: ReactNode;
  contentClassName?: string | undefined;
};

// Controlled cards own their open state; uncontrolled cards must not pass a
// change handler without a matching value. This keeps the two contracts from
// being mixed accidentally.
type Props = BaseProps &
  (
    | { open: boolean; onOpenChange?: ((open: boolean) => void) | undefined }
    | { open?: undefined; onOpenChange?: undefined }
  );

const chevron = (open: boolean) => (
  <ChevronRight
    aria-hidden="true"
    className={cn("size-4 shrink-0 transition-transform duration-200", open && "rotate-90")}
  />
);

// Shared disclosure card: one chevron-left header, an optional trailing meta
// chip and action, and a quiet hover state that makes the whole row feel clickable.
export function CollapsibleCard({
  title,
  titleField,
  toggleLabel,
  meta,
  description,
  action,
  open: openProp,
  onOpenChange,
  defaultOpen = false,
  collapsible = true,
  flat = false,
  children,
  contentClassName,
}: Props) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  // A static card owns no disclosure state, so it ignores whatever was passed.
  const open = collapsible ? (openProp ?? uncontrolledOpen) : true;
  const contentId = useId();

  function toggle() {
    const next = !open;
    if (openProp === undefined) setUncontrolledOpen(next);
    onOpenChange?.(next);
  }

  return (
    <Card
      className={cn(
        "gap-0 py-0",
        flat && "rounded-none bg-transparent py-0 ring-0 lg:px-4 lg:py-2",
      )}
    >
      <div
        className={cn(
          "flex items-center gap-1",
          !flat && "pr-2",
          collapsible && "transition-colors hover:bg-muted/40",
        )}
      >
        {!collapsible ? (
          // No chevron, so no chevron inset either: the title lines up with the
          // card body instead of being pushed right by an invisible spacer.
          <div
            className={cn(
              "flex min-w-0 flex-1 items-center gap-2 font-medium",
              flat ? "py-2" : "px-4 py-3",
            )}
          >
            {titleField ?? <span className="truncate">{title}</span>}
            {meta}
          </div>
        ) : titleField === undefined ? (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={open ? contentId : undefined}
            onClick={toggle}
            className={cn(
              "flex min-w-0 flex-1 items-center gap-2 rounded-lg text-left font-medium focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
              flat ? "py-2" : "px-4 py-3",
            )}
          >
            {chevron(open)}
            <span className="truncate">{title}</span>
            {meta}
          </button>
        ) : (
          // One control for the whole bar. It sits under the row and the title
          // column is lifted above it, so clicking anywhere but the title
          // toggles, and the bar is a single stop for keyboard and screen readers.
          <div className="relative flex min-w-0 flex-1 items-center gap-1 pr-2">
            <button
              type="button"
              aria-expanded={open}
              aria-controls={open ? contentId : undefined}
              aria-label={toggleLabel ?? (open ? "Collapse section" : "Expand section")}
              title={toggleLabel}
              onClick={toggle}
              className="absolute inset-0 rounded-lg focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none ml-2 grid w-8 shrink-0 self-stretch place-items-center text-muted-foreground"
            >
              {chevron(open)}
            </span>
            {/* Pulled back so the title sits as far from the chevron as the
                chevron sits from the card edge. Only the field takes clicks;
                its padding falls through to the bar. */}
            <div className="pointer-events-none relative -ml-1 flex min-w-0 items-center py-2">{titleField}</div>
            <div className="pointer-events-none relative flex min-w-0 flex-1 items-center gap-2 py-2">{meta}</div>
          </div>
        )}
        {/* Positioned so it paints over the bar control, without out-stacking
            the sticky unit headings above it. */}
        {action && <div className="relative shrink-0">{action}</div>}
      </div>
      {open && (
        <CardContent
          id={contentId}
          className={cn(
            "flex flex-col gap-4 pt-2 pb-4",
            flat && "px-0",
            contentClassName,
          )}
        >
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
          {children}
        </CardContent>
      )}
    </Card>
  );
}
