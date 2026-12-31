import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { GripVertical, Plus, Trash2 } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { EditorSettingsCard } from "@/components/EditorSettingsCard";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import type { UnitDraft } from "@/lib/drafts";
import { unitLabel } from "@/lib/units";

type Props = {
  units: UnitDraft[];
  onAdd: () => void;
  onUpdate: (key: string, patch: Partial<Pick<UnitDraft, "title">>) => void;
  onRemove: (key: string) => void;
  onMove: (key: string, toIndex: number) => void;
};

type RowRect = { top: number; height: number };

const REORDER_TRANSITION = { duration: 0.2, ease: [0.77, 0, 0.175, 1] } as const;

const HANDLE_CLASS =
  "inline-flex size-6 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground select-none hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none active:cursor-grabbing";

function pointerClientY(event: { activatorEvent: Event; delta: { y: number } }): number | null {
  const activator = event.activatorEvent as Partial<PointerEvent>;
  return typeof activator.clientY === "number" ? activator.clientY + event.delta.y : null;
}

function boundaryAt(clientY: number, rects: RowRect[]): number {
  for (let index = 0; index < rects.length; index += 1) {
    const rect = rects[index];
    if (!rect) continue;
    if (clientY < rect.top + rect.height / 2) return index;
  }
  return rects.length;
}

function resolveMove(fromIndex: number, slot: number): number {
  return fromIndex < slot ? slot - 1 : slot;
}

export default function CourseUnits({ units, onAdd, onUpdate, onRemove, onMove }: Props) {
  const inputs = useRef(new Map<string, HTMLInputElement>());
  const focusNewUnit = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const dragRects = useRef<RowRect[]>([]);
  const lastPointerY = useRef<number | null>(null);
  const canAdd = units.length === 0 || Boolean(units.at(-1)?.title.trim());
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const reduceMotion = useReducedMotion();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
  );

  useEffect(() => {
    if (!focusNewUnit.current) return;
    const last = units.at(-1);
    if (last) inputs.current.get(last.key)?.focus();
    focusNewUnit.current = false;
  }, [units]);

  function addUnit() {
    if (!canAdd) return;
    focusNewUnit.current = true;
    onAdd();
  }

  function resetDrag() {
    setDraggingKey(null);
    setDropIndex(null);
    setDragWidth(null);
    dragRects.current = [];
    lastPointerY.current = null;
  }

  function handleDragStart(event: DragStartEvent) {
    const key = String(event.active.id);
    const fromIndex = units.findIndex((unit) => unit.key === key);
    const container = containerRef.current;
    const activator = event.activatorEvent as Partial<PointerEvent>;
    lastPointerY.current = typeof activator.clientY === "number" ? activator.clientY : null;
    if (fromIndex === -1 || !container) return;
    const rows = Array.from(container.querySelectorAll<HTMLElement>("[data-unit-row]"));
    dragRects.current = rows.map((row) => {
      const rect = row.getBoundingClientRect();
      return { top: rect.top, height: rect.height };
    });
    const activeRow = rows[fromIndex];
    setDragWidth(activeRow ? activeRow.getBoundingClientRect().width : null);
    setDraggingKey(key);
    setDropIndex(fromIndex);
  }

  function handleDragMove(event: DragMoveEvent) {
    const key = String(event.active.id);
    const fromIndex = units.findIndex((unit) => unit.key === key);
    if (fromIndex === -1) return;
    const clientY = pointerClientY(event);
    if (clientY === null) return;
    lastPointerY.current = clientY;
    setDropIndex(resolveMove(fromIndex, boundaryAt(clientY, dragRects.current)));
  }

  function handleDragEnd(event: DragEndEvent) {
    const key = String(event.active.id);
    const fromIndex = units.findIndex((unit) => unit.key === key);
    if (fromIndex !== -1) {
      const clientY = pointerClientY(event) ?? lastPointerY.current;
      if (clientY !== null) {
        const toIndex = resolveMove(fromIndex, boundaryAt(clientY, dragRects.current));
        if (toIndex !== fromIndex && toIndex >= 0 && toIndex < units.length) {
          onMove(key, toIndex);
        }
      }
    }
    resetDrag();
  }

  const draggedIndex = draggingKey
    ? units.findIndex((unit) => unit.key === draggingKey)
    : -1;
  const destinationIndex =
    draggedIndex === -1
      ? -1
      : Math.max(0, Math.min(dropIndex ?? draggedIndex, units.length - 1));
  const activeUnit = draggedIndex === -1 ? undefined : units[draggedIndex];
  const previewUnits = (() => {
    if (draggedIndex === -1 || destinationIndex === -1) return units;
    const next = [...units];
    const [moved] = next.splice(draggedIndex, 1);
    if (moved) next.splice(destinationIndex, 0, moved);
    return next;
  })();

  return (
    <DndContext
      sensors={sensors}
      onDragStart={handleDragStart}
      onDragMove={handleDragMove}
      onDragEnd={handleDragEnd}
      onDragCancel={resetDrag}
    >
      <EditorSettingsCard title="Units" description="Group lectures, assignments, and projects by subject.">
        <div ref={containerRef} className="flex flex-col gap-2">
          {previewUnits.map((unit, index) => (
            <motion.div
              key={unit.key}
              layout={reduceMotion ? false : "position"}
              transition={REORDER_TRANSITION}
            >
              <DraggableUnitRow
                unit={unit}
                index={index}
                inputRef={(element) => {
                  if (element) inputs.current.set(unit.key, element);
                  else inputs.current.delete(unit.key);
                }}
                onUpdate={onUpdate}
                onRemove={onRemove}
                onMove={onMove}
                onEnter={addUnit}
              />
            </motion.div>
          ))}
          <Button variant="outline" size="sm" onClick={addUnit} disabled={!canAdd}>
            <Plus /> Add unit
          </Button>
        </div>
      </EditorSettingsCard>
      <DragOverlay>
        {activeUnit ? (
          <div style={{ width: dragWidth ?? undefined }} aria-hidden="true">
            <UnitRow
              unit={activeUnit}
              index={destinationIndex}
              overlay
              handle={
                <span className={HANDLE_CLASS}>
                  <GripVertical aria-hidden="true" className="size-4" />
                </span>
              }
            />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

function DraggableUnitRow({
  unit,
  index,
  inputRef,
  onUpdate,
  onRemove,
  onMove,
  onEnter,
}: {
  unit: UnitDraft;
  index: number;
  inputRef: Ref<HTMLInputElement>;
  onUpdate: (key: string, patch: Partial<Pick<UnitDraft, "title">>) => void;
  onRemove: (key: string) => void;
  onMove: (key: string, toIndex: number) => void;
  onEnter: () => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({
    id: unit.key,
  });

  const handle = (
    <button
      ref={setActivatorNodeRef}
      type="button"
      {...attributes}
      {...listeners}
      onKeyDown={(event: KeyboardEvent<HTMLButtonElement>) => {
        if (event.key === "ArrowUp" && index > 0) {
          event.preventDefault();
          onMove(unit.key, index - 1);
        } else if (event.key === "ArrowDown") {
          event.preventDefault();
          onMove(unit.key, index + 1);
        }
      }}
      aria-label={`Reorder Unit ${index + 1}`}
      title="Drag to reorder (or use the arrow keys)"
      className={HANDLE_CLASS}
    >
      <GripVertical aria-hidden="true" className="size-4" />
    </button>
  );

  return (
    <div ref={setNodeRef} data-unit-row>
      {isDragging ? (
        <UnitDropZone index={index} />
      ) : (
        <UnitRow
          unit={unit}
          index={index}
          inputRef={inputRef}
          handle={handle}
          onUpdate={onUpdate}
          onRemove={() => onRemove(unit.key)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            onEnter();
          }}
        />
      )}
    </div>
  );
}

function UnitRow({
  unit,
  index,
  inputRef,
  handle,
  overlay = false,
  onUpdate,
  onRemove,
  onKeyDown,
}: {
  unit: UnitDraft;
  index: number;
  inputRef?: Ref<HTMLInputElement>;
  handle: ReactNode;
  overlay?: boolean;
  onUpdate?: (key: string, patch: Partial<Pick<UnitDraft, "title">>) => void;
  onRemove?: () => void;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
}) {
  return (
    <div
      className={`flex items-center gap-1.5 rounded-lg ${
        overlay ? "bg-card shadow-lg ring-1 ring-border" : ""
      }`}
    >
      {handle}
      <span className="w-11 shrink-0 text-xs font-medium text-muted-foreground tabular-nums">
        Unit {index + 1}
      </span>
      <Input
        ref={inputRef}
        value={unit.title}
        onChange={(event) => onUpdate?.(unit.key, { title: event.target.value })}
        onKeyDown={onKeyDown}
        readOnly={overlay}
        tabIndex={overlay ? -1 : undefined}
        placeholder="Name"
        aria-label={overlay ? undefined : `Unit ${index + 1} name`}
        className="min-w-0 flex-1"
      />
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        onClick={overlay ? undefined : onRemove}
        tabIndex={overlay ? -1 : undefined}
        aria-label={overlay ? undefined : `Remove ${unitLabel(index, unit.title)}`}
      >
        <Trash2 />
      </Button>
    </div>
  );
}

function UnitDropZone({ index }: { index: number }) {
  return (
    <div className="flex h-8 items-center gap-1.5 rounded-lg bg-primary/10 px-1.5">
      <span className="inline-flex size-6 shrink-0 items-center justify-center text-primary">
        <GripVertical aria-hidden="true" className="size-4" />
      </span>
      <span className="w-11 shrink-0 text-xs font-medium text-primary tabular-nums">
        Unit {index + 1}
      </span>
      <span className="text-xs font-medium text-primary">Drop here</span>
    </div>
  );
}
