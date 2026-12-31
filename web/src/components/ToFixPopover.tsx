import { ChevronDown, Link2, Search, Trash2, TriangleAlert } from "lucide-react";
import { Popover } from "radix-ui";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import type { Draft } from "@/lib/drafts";
import { cn } from "@/lib/utils";
import type { ParentKind } from "@shared/model";

const PARENT_LABEL: Record<ParentKind, string> = {
  lecture: "Lecture",
  homework: "Assignment",
  project: "Project",
  exam: "Exam",
};

type LinkTarget = {
  key: string;
  kind: string;
  title: string;
};

type SearchableLinkMenuProps = {
  title: string;
  targets: LinkTarget[];
  onPick: (parentKey: string) => void;
  disabled?: boolean | undefined;
};

// A wide picker with a search field: imported courses can have dozens of
// lectures and assignments, so scrolling a long menu is not good enough.
function SearchableLinkMenu({ title, targets, onPick, disabled }: SearchableLinkMenuProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const normalizedQuery = query.trim().toLowerCase();
  const matches = targets.filter((target) =>
    `${target.kind} ${target.title}`.toLowerCase().includes(normalizedQuery),
  );
  const active = Math.min(activeIndex, Math.max(matches.length - 1, 0));

  useEffect(() => {
    itemRefs.current[active]?.scrollIntoView({ block: "nearest" });
  }, [active]);

  function choose(target: LinkTarget) {
    onPick(target.key);
    setOpen(false);
  }

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setQuery("");
          setActiveIndex(0);
        }
      }}
    >
      <Popover.Trigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          aria-label={`Link ${title} to an item`}
        >
          <Link2 aria-hidden="true" /> Link <ChevronDown aria-hidden="true" />
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={6}
          collisionPadding={12}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            inputRef.current?.focus();
          }}
          className="z-50 w-96 max-w-[calc(100vw-1.5rem)] origin-(--radix-popover-content-transform-origin) rounded-xl border bg-popover text-popover-foreground shadow-lg outline-none duration-150 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 motion-reduce:animate-none"
        >
          <div className="flex flex-col gap-2 border-b p-2">
            <p className="px-1 text-xs font-medium text-muted-foreground">Link to</p>
            <div className="relative">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                ref={inputRef}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setActiveIndex(0);
                }}
                onKeyDown={(event) => {
                  if (event.key === "ArrowDown") {
                    event.preventDefault();
                    setActiveIndex((index) => Math.min(index + 1, Math.max(matches.length - 1, 0)));
                  } else if (event.key === "ArrowUp") {
                    event.preventDefault();
                    setActiveIndex((index) => Math.max(index - 1, 0));
                  } else if (event.key === "Enter") {
                    event.preventDefault();
                    const target = matches[active];
                    if (target) choose(target);
                  }
                }}
                placeholder="Search lectures, assignments…"
                aria-label="Search items to link to"
                role="combobox"
                aria-expanded="true"
                aria-controls="link-target-options"
                aria-activedescendant={matches[active] ? `link-target-${matches[active].key}` : undefined}
                className="pl-8"
                autoComplete="off"
              />
            </div>
          </div>
          <ul
            id="link-target-options"
            role="listbox"
            aria-label="Items"
            className="max-h-80 overflow-y-auto p-1"
          >
            {matches.length === 0 ? (
              <li className="px-2 py-6 text-center text-sm text-muted-foreground">No matching items</li>
            ) : (
              matches.map((target, index) => (
                <li key={target.key}>
                  <button
                    id={`link-target-${target.key}`}
                    ref={(element) => {
                      itemRefs.current[index] = element;
                    }}
                    type="button"
                    role="option"
                    aria-selected={index === active}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => choose(target)}
                    className={cn(
                      "flex w-full items-start gap-2 rounded-lg px-2 py-2 text-left text-sm outline-none select-none",
                      index === active ? "bg-accent text-accent-foreground" : "hover:bg-accent/60",
                    )}
                  >
                    <span className="mt-0.5 shrink-0 rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                      {target.kind}
                    </span>
                    <span className="min-w-0 flex-1 break-words">{target.title}</span>
                  </button>
                </li>
              ))
            )}
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

type Props = {
  /** Readings that are not linked under any parent item yet. */
  readings: Draft[];
  /** Items a reading can be attached to. */
  parents: Draft[];
  onLink: (parentKey: string, readingKey: string) => void;
  onRemove: (readingKey: string) => void;
  disabled?: boolean | undefined;
};

// Imported courses can leave readings without a parent (e.g. a recitation
// reading whose lecture isn't in the ZIP). Keep them out of the assignment
// lists and collect them behind a header warning instead.
export function ToFixPopover({ readings, parents, onLink, onRemove, disabled }: Props) {
  if (!readings.length) return null;

  const linkTargets: LinkTarget[] = parents
    .filter((parent) => parent.kind !== "reading")
    .map((parent) => {
      const kind = parent.kind === "reading" ? "Reading" : PARENT_LABEL[parent.kind];
      return {
        key: parent.key,
        kind,
        title: parent.title.trim() || `Untitled ${kind.toLowerCase()}`,
      };
    });

  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="shrink-0"
          disabled={disabled}
          aria-label={`To fix: ${readings.length} ${readings.length === 1 ? "issue" : "issues"}`}
        >
          <TriangleAlert aria-hidden="true" className="text-amber-600 dark:text-amber-500" />
          To fix
          <span className="rounded-full bg-muted px-1.5 text-xs font-medium tabular-nums text-muted-foreground">
            {readings.length}
          </span>
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={6}
          collisionPadding={12}
          className="z-50 w-96 max-w-[calc(100vw-1.5rem)] origin-(--radix-popover-content-transform-origin) rounded-xl border bg-popover text-popover-foreground shadow-lg outline-none duration-150 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 motion-reduce:animate-none"
        >
          <div className="border-b px-4 py-3">
            <h2 className="text-sm font-medium">To fix</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Readings not attached to a lecture or assignment yet. Link them from a parent item, or
              remove them.
            </p>
          </div>
          <ul className="max-h-80 overflow-y-auto p-2">
            {readings.map((reading) => {
              const title = reading.title.trim() || "Untitled reading";
              const url = reading.resources[0]?.url ?? "";
              return (
                <li
                  key={reading.key}
                  className="flex items-center gap-2 rounded-lg px-2 py-2 hover:bg-muted/60"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">{title}</p>
                    {url && <p className="truncate text-xs text-muted-foreground">{url}</p>}
                  </div>
                  {linkTargets.length > 0 && (
                    <SearchableLinkMenu
                      title={title}
                      targets={linkTargets}
                      onPick={(parentKey) => onLink(parentKey, reading.key)}
                      disabled={disabled}
                    />
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={disabled}
                    onClick={() => onRemove(reading.key)}
                    aria-label={`Remove ${title}`}
                    title="Remove reading"
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </li>
              );
            })}
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
