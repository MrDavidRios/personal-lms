import { ChevronRight } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/Card";
import { cn } from "@/lib/utils";

type Props = {
  title: ReactNode;
  meta?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  defaultOpen?: boolean | (() => boolean);
  children: ReactNode;
  contentClassName?: string;
};

// Shared disclosure card: one chevron-left header, an optional trailing meta
// chip and action, and a quiet hover state that makes the whole row feel clickable.
export function CollapsibleCard({
  title,
  meta,
  description,
  action,
  open: openProp,
  onOpenChange,
  defaultOpen = false,
  children,
  contentClassName,
}: Props) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const open = openProp ?? uncontrolledOpen;
  const contentId = useId();

  function toggle() {
    const next = !open;
    if (openProp === undefined) setUncontrolledOpen(next);
    onOpenChange?.(next);
  }

  return (
    <Card className="gap-0 py-0">
      <div className="flex items-center gap-1 pr-2 transition-colors hover:bg-muted/40">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? contentId : undefined}
          onClick={toggle}
          className="flex min-w-0 flex-1 items-center gap-2 px-4 py-3 text-left font-medium"
        >
          <ChevronRight
            aria-hidden="true"
            className={cn("size-4 shrink-0 transition-transform duration-200", open && "rotate-90")}
          />
          <span className="truncate">{title}</span>
          {meta}
        </button>
        {action}
      </div>
      {open && (
        <CardContent id={contentId} className={cn("flex flex-col gap-4 pt-2 pb-4", contentClassName)}>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
          {children}
        </CardContent>
      )}
    </Card>
  );
}
