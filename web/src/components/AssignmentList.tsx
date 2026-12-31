import { ChevronsDownUp, ChevronsUpDown, Plus } from "lucide-react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import AssignmentCard from "@/components/AssignmentCard";
import { Button } from "@/components/ui/Button";
import { buildRows } from "@/lib/assignment-rows";
import type { Draft, DraftStatus, UnitDraft } from "@/lib/drafts";

/** Gap between rows, plus the bar's own padding, kept in one place so the
 * sticky overlay's push-up matches the in-flow header row it replaces. */
const ROW_GAP = 8;
const HEADER_ESTIMATE = 44; // header bar + ROW_GAP
const OPEN_CARD_ESTIMATE = 574;
const CLOSED_CARD_ESTIMATE = 42;

// The list scrolls inside different elements per breakpoint: the assignment
// section owns the scroll from lg up, while below lg the whole page scrolls.
// Measure where the list starts inside that scroll content so item offsets,
// ranges, and the sticky overlay all agree with the DOM.
function useScrollMargin(
  getScrollElement: () => HTMLElement | null,
  listRef: RefObject<HTMLDivElement | null>,
) {
  const [margin, setMargin] = useState(0);

  useLayoutEffect(() => {
    const list = listRef.current;
    const scroller = getScrollElement();
    if (!list || !scroller) return undefined;

    const update = () => {
      const next =
        list.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
      setMargin((current) => (Math.abs(current - next) < 0.5 ? current : next));
    };

    update();
    const observer = new ResizeObserver(update);
    observer.observe(list);
    // The scroll content root grows/shrinks whenever anything above the list
    // changes height (collapsing settings, the thumbnail loading, …).
    const content = scroller.firstElementChild;
    if (content) observer.observe(content);
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [getScrollElement, listRef]);

  return margin;
}

type GroupHeaderProps = {
  title: string | null;
  draftKeys: string[];
  selecting: boolean;
  selectedKeys: ReadonlySet<string>;
  isOpen: (key: string) => boolean;
  onAdd: () => void;
  addLabel: string;
  onSelectGroup: (keys: string[]) => void;
  onToggleGroup: (keys: string[], select: boolean) => void;
  onSetAllOpen: (keys: string[], open: boolean) => void;
};

function GroupHeader({
  title,
  draftKeys: keys,
  selecting,
  selectedKeys,
  isOpen,
  onAdd,
  addLabel,
  onSelectGroup,
  onToggleGroup,
  onSetAllOpen,
}: GroupHeaderProps) {
  const allCollapsed = keys.every((key) => !isOpen(key));
  const allSelected = keys.every((key) => selectedKeys.has(key));
  const toggleLabel = allCollapsed ? "Expand all" : "Collapse all";
  const groupTitle = title ?? "uncategorized";
  return (
    <div className="-mx-4 flex min-h-9 items-center justify-between gap-2 bg-background px-4 pt-1 pb-1 sm:-mx-6 sm:px-6 lg:-mx-6 lg:px-6">
      {title && <h3 className="text-sm font-medium text-muted-foreground">{title}</h3>}
      <div className="ml-auto flex items-center gap-1">
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground active:translate-y-0! active:bg-border"
          onClick={onAdd}
          aria-label={addLabel}
          title={addLabel}
        >
          <Plus aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground"
          aria-label={`${selecting && allSelected ? "Deselect" : "Select"} all ${groupTitle}`}
          onClick={() => (selecting ? onToggleGroup(keys, !allSelected) : onSelectGroup(keys))}
        >
          {selecting && allSelected ? "Deselect all" : "Select all"}
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground active:translate-y-0! active:bg-border"
          onClick={() => onSetAllOpen(keys, allCollapsed)}
          aria-label={toggleLabel}
          title={toggleLabel}
        >
          {allCollapsed ? <ChevronsUpDown aria-hidden="true" /> : <ChevronsDownUp aria-hidden="true" />}
        </Button>
      </div>
    </div>
  );
}

type Props = {
  drafts: Draft[];
  unitDrafts: UnitDraft[];
  readings: Draft[];
  getReadings: () => Draft[];
  lectures: Draft[];
  statusByKey: ReadonlyMap<string, DraftStatus>;
  selecting: boolean;
  selectedKeys: ReadonlySet<string>;
  isOpen: (key: string) => boolean;
  onOpenChange: (key: string, open: boolean) => void;
  onChange: (key: string, draft: Draft) => void;
  onMoveDraft: (key: string, direction: "up" | "down") => void;
  onRemove: (key: string) => void;
  onSelect: (key: string, select: boolean, range: boolean) => void;
  onAddReading: (key: string) => void;
  onLinkReading: (parentKey: string, readingKey: string) => void;
  onUnlinkReading: (parentKey: string, readingKey: string) => void;
  onSelectGroup: (keys: string[]) => void;
  onToggleGroup: (keys: string[], select: boolean) => void;
  onSetAllOpen: (keys: string[], open: boolean) => void;
  /** Adds a card of the active tab's kind to the given unit, or uncategorized when null. */
  onAddDraft: (unitKey: string | null) => void;
  addLabel: string;
  getScrollElement: () => HTMLElement | null;
};

// Virtualized assignment list: only the cards in (and just around) the viewport
// are mounted, so switching tabs no longer mounts every card at once. Group
// headers keep their sticky behavior through a pinned overlay above the list.
export default function AssignmentList({
  drafts,
  unitDrafts,
  readings,
  getReadings,
  lectures,
  statusByKey,
  selecting,
  selectedKeys,
  isOpen,
  onOpenChange,
  onChange,
  onMoveDraft,
  onRemove,
  onSelect,
  onAddReading,
  onLinkReading,
  onUnlinkReading,
  onSelectGroup,
  onToggleGroup,
  onSetAllOpen,
  onAddDraft,
  addLabel,
  getScrollElement,
}: Props) {
  const addToGroup = useCallback(
    (groupKey: string) => {
      onAddDraft(groupKey === "uncategorized" ? null : groupKey);
    },
    [onAddDraft],
  );
  const rows = useMemo(() => buildRows(drafts, unitDrafts), [drafts, unitDrafts]);
  const listRef = useRef<HTMLDivElement | null>(null);
  const scrollMargin = useScrollMargin(getScrollElement, listRef);

  const estimateSize = useCallback(
    (index: number) => {
      const row = rows[index];
      if (!row) return OPEN_CARD_ESTIMATE + ROW_GAP;
      if (row.type === "header") return HEADER_ESTIMATE;
      return (isOpen(row.draft.key) ? OPEN_CARD_ESTIMATE : CLOSED_CARD_ESTIMATE) + ROW_GAP;
    },
    [rows, isOpen],
  );

  // Fold the open state into the virtual key so a card that toggles while
  // unmounted (e.g. "Collapse all" on a group below the fold) stops reusing the
  // measurement cached for its previous state. The React key stays the stable
  // row key so the DOM node — and focus on the toggle — is not remounted.
  const getItemKey = useCallback(
    (index: number) => {
      const row = rows[index];
      if (!row) return String(index);
      if (row.type === "header") return row.key;
      return `${row.key}:${isOpen(row.draft.key) ? "open" : "closed"}`;
    },
    [rows, isOpen],
  );

  // TanStack Virtual is not React Compiler-aware; this component simply opts out of memoization.
  // oxlint-disable-next-line react/incompatible-library
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement,
    estimateSize,
    getItemKey,
    scrollMargin,
    overscan: 2,
  });

  // A newly added card lands at the end of its group, which can be below the
  // fold: bring it into view so its title field can take focus.
  const previousCount = useRef(drafts.length);
  useEffect(() => {
    const previous = previousCount.current;
    previousCount.current = drafts.length;
    if (drafts.length <= previous) return undefined;
    let index = -1;
    for (let i = rows.length - 1; i >= 0; i--) {
      const row = rows[i];
      if (row?.type === "card" && statusByKey.get(row.draft.key) === "new") {
        index = i;
        break;
      }
    }
    if (index < 0) return undefined;
    const frame = requestAnimationFrame(() => {
      virtualizer.scrollToIndex(index, { align: "start" });
    });
    return () => cancelAnimationFrame(frame);
  }, [drafts.length, rows, statusByKey, virtualizer]);

  const items = virtualizer.getVirtualItems();
  const measurements = virtualizer.measurementsCache;
  const contentOffset = virtualizer.scrollOffset ?? 0;

  // Pin the header of the group whose cards fill the top of the viewport, and
  // slide it out as the next group's header arrives (native sticky semantics,
  // kept working while off-screen header rows are unmounted).
  let pinned: { index: number; size: number } | null = null;
  let nextHeaderStart: number | null = null;
  for (let i = 0; i < rows.length; i++) {
    if (rows[i]?.type !== "header") continue;
    const measurement = measurements[i];
    if (!measurement) continue;
    if (measurement.start > contentOffset) {
      if (pinned) {
        nextHeaderStart = measurement.start;
        break;
      }
      continue;
    }
    if (measurement.end <= contentOffset) {
      pinned = { index: i, size: measurement.size };
      nextHeaderStart = null;
    } else {
      // The in-flow header itself is still on screen at the top: no overlay.
      pinned = null;
      nextHeaderStart = null;
    }
  }
  let push = 0;
  if (pinned) {
    const barHeight = Math.max(0, pinned.size - ROW_GAP);
    if (nextHeaderStart !== null) {
      push = Math.min(barHeight, Math.max(0, contentOffset + barHeight - nextHeaderStart));
    }
  }
  const pinnedRow = pinned ? rows[pinned.index] : undefined;

  return (
    <div ref={listRef} className="relative w-full">
      {pinnedRow?.type === "header" && (
        <div className="pointer-events-none sticky top-0 z-20 h-0">
          <div
            className="pointer-events-auto"
            style={push > 0 ? { transform: `translateY(-${push}px)` } : undefined}
          >
            <GroupHeader
              title={pinnedRow.title}
              draftKeys={pinnedRow.draftKeys}
              selecting={selecting}
              selectedKeys={selectedKeys}
              isOpen={isOpen}
              onAdd={() => addToGroup(pinnedRow.groupKey)}
              addLabel={addLabel}
              onSelectGroup={onSelectGroup}
              onToggleGroup={onToggleGroup}
              onSetAllOpen={onSetAllOpen}
            />
          </div>
        </div>
      )}
      <div
        className="relative w-full"
        // getTotalSize() is already relative to the list: item starts include
        // scrollMargin but the total subtracts it. Subtracting it again made
        // the container shorter than the last row, so the card overflowed onto
        // the Add button below the list.
        style={{ height: Math.max(0, virtualizer.getTotalSize()) }}
      >
        {items.map((item) => {
          const row = rows[item.index];
          if (!row) return null;
          const offset = item.start - scrollMargin;
          return (
            <div
              key={row.key}
              data-index={item.index}
              ref={virtualizer.measureElement}
              className="absolute top-0 left-0 w-full"
              style={{ transform: `translateY(${offset}px)` }}
            >
              {row.type === "header" ? (
                <div className="pb-2">
                  <GroupHeader
                    title={row.title}
                    draftKeys={row.draftKeys}
                    selecting={selecting}
                    selectedKeys={selectedKeys}
                    isOpen={isOpen}
                    onAdd={() => addToGroup(row.groupKey)}
                    addLabel={addLabel}
                    onSelectGroup={onSelectGroup}
                    onToggleGroup={onToggleGroup}
                    onSetAllOpen={onSetAllOpen}
                  />
                </div>
              ) : (
                <div className={row.lastInGroup ? "pb-4" : "pb-2"}>
                  <AssignmentCard
                    draft={row.draft}
                    units={unitDrafts}
                    readings={readings}
                    getReadings={getReadings}
                    lectures={row.draft.kind === "exam" ? lectures : undefined}
                    open={isOpen(row.draft.key)}
                    status={statusByKey.get(row.draft.key)}
                    selecting={selecting}
                    selected={selectedKeys.has(row.draft.key)}
                    canMoveUp={!row.firstInGroup}
                    canMoveDown={!row.lastInGroup}
                    onSelect={onSelect}
                    onOpenChange={onOpenChange}
                    onChange={onChange}
                    onMove={onMoveDraft}
                    onRemove={onRemove}
                    onAddReading={onAddReading}
                    onLinkReading={onLinkReading}
                    onUnlinkReading={onUnlinkReading}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
