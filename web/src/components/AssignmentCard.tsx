import { ArrowDown, ArrowUp, Check, ChevronDown, ChevronRight, Eye, EyeOff, Link2, MoreHorizontal, Plus, Sparkles, Trash2, X } from "lucide-react";
import { memo } from "react";
import { format } from "date-fns";
import { DropdownMenu } from "radix-ui";
import { Button } from "@/components/ui/Button";
import { Tooltip } from "@/components/ui/Tooltip";
import { Badge } from "@/components/ui/Badge";
import { CollapsibleCard } from "@/components/CollapsibleCard";
import { Checkbox } from "@/components/ui/Checkbox";
import { DateTimePicker } from "@/components/ui/DateTimePicker";
import { EditableText } from "@/components/ui/EditableText";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { Textarea } from "@/components/ui/Textarea";
import { ReadingEditor } from "@/components/ReadingEditor";
import { REMINDER_OPTIONS, type Draft, type DraftStatus, type UnitDraft } from "@/lib/drafts";
import { unitLabel } from "@/lib/units";
import type { ReminderBefore } from "@shared/model";
type Props = {
  draft: Draft;
  units: UnitDraft[];
  /** Every reading draft in the course, shared between its parent items. */
  readings: Draft[];
  /** Reads the current readings when a lazy menu opens, without re-rendering the card. */
  getReadings?: (() => Draft[]) | undefined;
  /** Every lecture draft in the course, for exam associations. */
  lectures?: Draft[] | undefined;
  open: boolean;
  status?: DraftStatus | undefined;
  /** Whether the editor is in bulk-selection mode. */
  selecting?: boolean | undefined;
  selected?: boolean | undefined;
  canMoveUp?: boolean | undefined;
  canMoveDown?: boolean | undefined;
  onSelect?: ((key: string, selected: boolean, range: boolean) => void) | undefined;
  onOpenChange: (key: string, open: boolean) => void;
  onChange: (key: string, draft: Draft) => void;
  onMove?: ((key: string, direction: "up" | "down") => void) | undefined;
  onRemove: (key: string) => void;
  onAddReading?: ((parentKey: string) => void) | undefined;
  onLinkReading?: ((parentKey: string, readingKey: string) => void) | undefined;
  onUnlinkReading?: ((parentKey: string, readingKey: string) => void) | undefined;
};

const STATUS_LABELS: Record<DraftStatus, string> = {
  new: "New",
  edited: "Edited",
};

const STATUS_HINTS: Record<DraftStatus, string> = {
  new: "Not saved yet — this will be added when you save changes.",
  edited: "Changed since the last save.",
};

const TITLE_LABELS: Record<Draft["kind"], string> = {
  lecture: "Lecture title",
  reading: "Reading title",
  homework: "Assignment title",
  project: "Project title",
  exam: "Exam title",
};

const UNTITLED: Record<Draft["kind"], string> = {
  lecture: "Untitled lecture",
  reading: "Untitled reading",
  homework: "Untitled assignment",
  project: "Untitled project",
  exam: "Untitled exam",
};

const REMOVE_LABELS: Record<Draft["kind"], string> = {
  lecture: "Remove lecture",
  reading: "Remove reading",
  homework: "Remove assignment",
  project: "Remove project",
  exam: "Remove exam",
};

// Compact due line for the collapsed header, e.g. "Due 11/29/26 at 11:00 AM".
function dueLabel(value: string | null): string | null {
  if (!value) return null;
  const due = new Date(value);
  if (Number.isNaN(due.getTime())) return null;
  return `Due ${format(due, "MM/dd/yy")} at ${format(due, "h:mm a")}`;
}


function MultiSelectDropdown({
  label,
  placeholder,
  emptyText,
  options,
  selected,
  onToggle,
}: {
  label: string;
  placeholder: string;
  emptyText: string;
  options: { key: string; title: string }[];
  selected: string[];
  onToggle: (key: string, selected: boolean) => void;
}) {
  const selectedOptions = selected
    .map((key) => options.find((option) => option.key === key))
    .filter((option): option is { key: string; title: string } => Boolean(option));
  const onlySelected = selectedOptions.length === 1 ? selectedOptions[0] : undefined;
  const summary = onlySelected
    ? onlySelected.title
    : selectedOptions.length > 1
      ? `${selectedOptions.length} selected`
      : placeholder;

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button
          type="button"
          variant="outline"
          aria-label={label}
          className="group/select w-full justify-between gap-2 border-input bg-transparent font-normal"
          disabled={options.length === 0}
        >
          <span className="min-w-0 truncate text-left">
            {options.length === 0 ? emptyText : summary}
          </span>
          <ChevronDown
            aria-hidden="true"
            className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]/select:rotate-180"
          />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={4}
          className="z-50 max-h-72 w-(--radix-dropdown-menu-trigger-width) overflow-y-auto rounded-lg border bg-popover p-1 text-popover-foreground shadow-md"
        >
          {options.map((option) => (
            <DropdownMenu.CheckboxItem
              key={option.key}
              checked={selected.includes(option.key)}
              onCheckedChange={(checked) => onToggle(option.key, checked)}
              onSelect={(event) => event.preventDefault()}
              className="relative flex cursor-default items-center rounded-md py-2 pr-2 pl-7 text-sm outline-none select-none focus:bg-accent focus:text-accent-foreground"
            >
              <DropdownMenu.ItemIndicator className="absolute left-2 inline-flex items-center">
                <Check aria-hidden="true" className="size-4" />
              </DropdownMenu.ItemIndicator>
              <span className="min-w-0 truncate">{option.title}</span>
            </DropdownMenu.CheckboxItem>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function LinkExistingReadingItems({
  parentKey,
  linkedIds,
  getReadings,
  onLinkReading,
}: {
  parentKey: string;
  linkedIds: string[];
  getReadings: () => Draft[];
  onLinkReading?: ((parentKey: string, readingKey: string) => void) | undefined;
}) {
  const linkable = getReadings().filter((reading) => !linkedIds.includes(reading.key));
  return (
    <>
      <DropdownMenu.Label className="px-2 py-1.5 text-xs font-medium text-muted-foreground">
        Share an existing reading
      </DropdownMenu.Label>
      {linkable.map((reading) => (
        <DropdownMenu.Item
          key={reading.key}
          onSelect={() => onLinkReading?.(parentKey, reading.key)}
          className="flex cursor-default items-center gap-2 rounded-md px-2 py-2 text-sm whitespace-nowrap outline-none select-none focus:bg-accent focus:text-accent-foreground"
        >
          <span className="truncate">{reading.title.trim() || "Untitled reading"}</span>
        </DropdownMenu.Item>
      ))}
    </>
  );
}

function LinkExistingReadingsMenu({
  parentKey,
  linkedIds,
  getReadings,
  onLinkReading,
}: {
  parentKey: string;
  linkedIds: string[];
  getReadings: () => Draft[];
  onLinkReading?: ((parentKey: string, readingKey: string) => void) | undefined;
}) {
  const hasLinkable = getReadings().some((reading) => !linkedIds.includes(reading.key));
  if (!hasLinkable) return null;
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button type="button" variant="outline" size="sm">
          <Link2 aria-hidden="true" /> Link existing <ChevronDown aria-hidden="true" />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={4}
          className="z-50 max-h-72 w-60 overflow-y-auto rounded-lg border bg-popover p-1 text-popover-foreground shadow-md"
        >
          <LinkExistingReadingItems
            parentKey={parentKey}
            linkedIds={linkedIds}
            getReadings={getReadings}
            onLinkReading={onLinkReading}
          />
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function AssignmentCard({
  draft,
  units,
  readings,
  getReadings,
  lectures = [],
  open,
  status,
  selecting,
  selected,
  canMoveUp,
  canMoveDown,
  onSelect,
  onOpenChange,
  onChange,
  onMove,
  onRemove,
  onAddReading,
  onLinkReading,
  onUnlinkReading,
}: Props) {
  const readCurrentReadings = getReadings ?? (() => readings);
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => onChange(draft.key, { ...draft, [key]: value });
  const idFor = (name: string) => `${draft.key}-${name}`;
  const untitled = UNTITLED[draft.kind];
  const readingsByKey = new Map(readings.map((reading) => [reading.key, reading]));
  const linkedReadings = draft.readingIds
    .map((ref) => readingsByKey.get(ref))
    .filter((reading): reading is Draft => Boolean(reading));
  // Only the collapsed header needs it; the open card already shows the pickers.
  // CourseEditor always controls `open`, so `false` is the reliable collapsed state.
  const collapsedDue = open ? null : dueLabel(draft.dueDate);
  const selectedUnit = draft.unitKey ? units.find((unit) => unit.key === draft.unitKey) : undefined;
  const unitOptions = [
    { value: "__none", label: "No unit" },
    ...units.map((unit, index) => ({ value: unit.key, label: unitLabel(index, unit.title) })),
  ];
  // A unit key that is no longer in the list reads as "No unit", matching the trigger label.
  const unitValue = selectedUnit ? selectedUnit.key : "__none";

  function toggleBefore(value: ReminderBefore, on: boolean) {
    set("remindBefore", on ? [...draft.remindBefore, value] : draft.remindBefore.filter((v) => v !== value));
  }

  function toggleLink(field: "unitIds" | "lectureIds", ref: string, on: boolean) {
    set(field, on ? [...new Set([...draft[field], ref])] : draft[field].filter((value) => value !== ref));
  }

  return (
    <CollapsibleCard
      title={untitled}
      titleField={
        <div className="flex min-w-0 items-center gap-0.5">
          {selecting && (
            <Checkbox
              checked={selected}
              // Click handles both mouse and keyboard activation, and carries
              // the Shift state a range selection needs.
              onClick={(event) => onSelect?.(draft.key, !selected, event.shiftKey)}
              aria-label={`Select ${draft.title.trim() || untitled}`}
              // The card bar ignores pointer events; the box must accept them.
              // The tighter gap needs a smaller click halo so it stops inside the
              // title's own left padding instead of over the first letter.
              className="pointer-events-auto relative after:-inset-x-1.5"
            />
          )}
          <EditableText
            value={draft.title}
            onChange={(value) => set("title", value)}
            placeholder={untitled}
            aria-label={TITLE_LABELS[draft.kind]}
            // A draft that has no id yet was just added, so start typing right away.
            autoFocus={status === "new"}
          />
        </div>
      }
      toggleLabel={`${open ? "Collapse" : "Expand"} ${draft.title.trim() || untitled}`}
      meta={
        status ||
        (draft.kind !== "reading" && (draft.hidden || draft.extra)) ? (
          <>
            {draft.extra && draft.kind !== "reading" && (
              <Badge variant="outline" title="Visible to students, but not counted toward progress">
                Extra
              </Badge>
            )}
            {draft.hidden && draft.kind !== "reading" && (
              <Tooltip content="Hidden from students">
                <span className="pointer-events-auto inline-flex text-muted-foreground">
                  <EyeOff aria-hidden="true" className="size-3.5" />
                  <span className="sr-only">Hidden from students</span>
                </span>
              </Tooltip>
            )}
            {status && (
              <Badge variant={status === "new" ? "default" : "outline"} title={STATUS_HINTS[status]}>
                {STATUS_LABELS[status]}
              </Badge>
            )}
          </>
        ) : undefined
      }
      defaultOpen
      open={open}
      onOpenChange={(next) => onOpenChange(draft.key, next)}
      contentClassName="gap-6"
      action={
        <div className="flex min-w-0 items-center gap-2">
          {collapsedDue && <span className="truncate text-xs text-muted-foreground">{collapsedDue}</span>}
          {onMove && (
            <div className="flex items-center gap-0.5">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={!canMoveUp}
                onClick={() => onMove(draft.key, "up")}
                aria-label={`Move ${draft.title.trim() || untitled} up`}
                title="Move up"
              >
                <ArrowUp aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={!canMoveDown}
                onClick={() => onMove(draft.key, "down")}
                aria-label={`Move ${draft.title.trim() || untitled} down`}
                title="Move down"
              >
                <ArrowDown aria-hidden="true" />
              </Button>
            </div>
          )}
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <Button variant="ghost" size="icon" aria-label="Assignment actions">
                <MoreHorizontal />
              </Button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="end"
                sideOffset={4}
                className="z-50 w-48 rounded-lg border bg-popover p-1 text-popover-foreground shadow-md"
              >
                {draft.kind !== "reading" && (
                  <>
                    <DropdownMenu.Sub>
                      <DropdownMenu.SubTrigger className="flex cursor-default items-center gap-2 rounded-md px-2 py-2 text-sm outline-none select-none focus:bg-accent focus:text-accent-foreground data-[state=open]:bg-accent">
                        <span className="min-w-0 flex-1 truncate">Move to unit</span>
                        <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
                      </DropdownMenu.SubTrigger>
                      <DropdownMenu.Portal>
                        <DropdownMenu.SubContent
                          sideOffset={6}
                          className="z-50 max-h-72 w-max min-w-64 max-w-[min(32rem,var(--radix-dropdown-menu-content-available-width))] overflow-y-auto rounded-lg border bg-popover p-1 text-popover-foreground shadow-md"
                        >
                          <DropdownMenu.RadioGroup
                            value={unitValue}
                            onValueChange={(value) => set("unitKey", value === "__none" ? null : value)}
                          >
                            {unitOptions.map((option) => (
                              <DropdownMenu.RadioItem
                                key={option.value}
                                value={option.value}
                                className="relative flex cursor-default items-center rounded-md py-2 pr-2 pl-7 text-sm outline-none select-none focus:bg-accent focus:text-accent-foreground"
                              >
                                <DropdownMenu.ItemIndicator className="absolute left-2 inline-flex items-center">
                                  <Check aria-hidden="true" className="size-4" />
                                </DropdownMenu.ItemIndicator>
                                <span className="min-w-0 flex-1 truncate">{option.label}</span>
                              </DropdownMenu.RadioItem>
                            ))}
                          </DropdownMenu.RadioGroup>
                        </DropdownMenu.SubContent>
                      </DropdownMenu.Portal>
                    </DropdownMenu.Sub>
                    <DropdownMenu.Item
                      onSelect={() => set("hidden", !draft.hidden)}
                      className="flex cursor-default items-center gap-2 rounded-md px-2 py-2 text-sm outline-none select-none focus:bg-accent focus:text-accent-foreground"
                    >
                      {draft.hidden ? (
                        <Eye aria-hidden="true" className="size-4" />
                      ) : (
                        <EyeOff aria-hidden="true" className="size-4" />
                      )}
                      {draft.hidden ? "Show to students" : "Hide from students"}
                    </DropdownMenu.Item>
                    <DropdownMenu.Item
                      onSelect={() => set("extra", !draft.extra)}
                      className="flex cursor-default items-center gap-2 rounded-md px-2 py-2 text-sm outline-none select-none focus:bg-accent focus:text-accent-foreground"
                    >
                      <Sparkles aria-hidden="true" className="size-4" />
                      {draft.extra ? "Mark as required" : "Mark as extra"}
                    </DropdownMenu.Item>
                    <div className="-mx-1 my-1 h-px bg-border" aria-hidden="true" />
                  </>
                )}
                <DropdownMenu.Item
                  onSelect={() => onRemove(draft.key)}
                  className="flex cursor-default items-center gap-2 rounded-md px-2 py-2 text-sm whitespace-nowrap text-destructive outline-none select-none focus:bg-destructive/10"
                >
                  <Trash2 aria-hidden="true" className="size-4" /> {REMOVE_LABELS[draft.kind]}
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
      }
    >
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start">
      <div className="flex flex-col gap-6">
        <section className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor={idFor("description")}>Description</Label>
            <Textarea
              id={idFor("description")}
              value={draft.description}
              onChange={(e) => set("description", e.target.value)}
            />
          </div>
        </section>

        {draft.kind === "exam" && (
          <>
            <fieldset className="flex flex-col gap-2">
              <legend className="text-sm font-medium">Units covered</legend>
              <MultiSelectDropdown
                label="Units covered"
                placeholder="Select units"
                emptyText="Add units to the course to link them."
                options={units.map((unit, index) => ({
                  key: unit.key,
                  title: unitLabel(index, unit.title),
                }))}
                selected={draft.unitIds}
                onToggle={(key, on) => toggleLink("unitIds", key, on)}
              />
            </fieldset>

            <fieldset className="flex flex-col gap-2">
              <legend className="text-sm font-medium">Lectures covered</legend>
              <MultiSelectDropdown
                label="Lectures covered"
                placeholder="Select lectures"
                emptyText="Add lectures to the course to link them."
                options={lectures.map((lecture) => ({
                  key: lecture.key,
                  title: lecture.title.trim() || "Untitled lecture",
                }))}
                selected={draft.lectureIds}
                onToggle={(key, on) => toggleLink("lectureIds", key, on)}
              />
            </fieldset>
          </>
        )}

        {draft.kind !== "reading" && (
          <fieldset className="rounded-xl border bg-muted/40 p-3">
            <legend className="rounded-lg border bg-card px-3 py-1 text-sm font-medium">Resources</legend>
            <div className="flex flex-col gap-2">
              {draft.resources.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Add labeled links such as Notes and Video.
                </p>
              ) : (
                draft.resources.map((resource, index) => (
                  <div key={index} className="grid gap-2 sm:grid-cols-[10rem_minmax(0,1fr)_auto]">
                    <Input
                      aria-label={`Resource ${index + 1} label`}
                      placeholder="Notes"
                      value={resource.label}
                      onChange={(e) =>
                        set(
                          "resources",
                          draft.resources.map((item, i) =>
                            i === index ? { ...item, label: e.target.value } : item,
                          ),
                        )
                      }
                    />
                    <Input
                      type="url"
                      inputMode="url"
                      aria-label={`Resource ${index + 1} URL`}
                      placeholder="https://"
                      value={resource.url}
                      onChange={(e) =>
                        set(
                          "resources",
                          draft.resources.map((item, i) =>
                            i === index ? { ...item, url: e.target.value } : item,
                          ),
                        )
                      }
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove resource ${index + 1}`}
                      title="Remove resource"
                      onClick={() => set("resources", draft.resources.filter((_, i) => i !== index))}
                    >
                      <X aria-hidden="true" />
                    </Button>
                  </div>
                ))
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-fit"
                onClick={() => set("resources", [...draft.resources, { label: "", url: "" }])}
              >
                <Plus aria-hidden="true" /> Add resource
              </Button>
            </div>
          </fieldset>
        )}

        <fieldset className="rounded-xl border bg-muted/40 p-3">
          <legend className="rounded-lg border bg-card px-3 py-1 text-sm font-medium">Readings</legend>
          <div className="flex flex-col gap-3">
            {linkedReadings.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No readings yet. Add one here or link an existing reading to share it.
              </p>
            ) : (
              linkedReadings.map((reading) => (
                <ReadingEditor
                  key={reading.key}
                  reading={reading}
                  autoFocus={!reading.id && !reading.title}
                  onChange={onChange}
                  action={
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => onUnlinkReading?.(draft.key, reading.key)}
                      aria-label={`Unlink ${reading.title.trim() || "untitled reading"} from this item`}
                      title="Unlink from this item"
                    >
                      <X aria-hidden="true" />
                    </Button>
                  }
                />
              ))
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => onAddReading?.(draft.key)}>
                <Plus aria-hidden="true" /> New reading
              </Button>
              <LinkExistingReadingsMenu
                parentKey={draft.key}
                linkedIds={draft.readingIds}
                getReadings={readCurrentReadings}
                onLinkReading={onLinkReading}
              />
            </div>
          </div>
        </fieldset>

        <section className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-x-6 gap-y-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor={idFor("start")}>Starts</Label>
              <DateTimePicker
                id={idFor("start")}
                value={draft.startDate}
                onChange={(value) => set("startDate", value)}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor={idFor("due")}>Due</Label>
              <DateTimePicker
                id={idFor("due")}
                value={draft.dueDate}
                defaultTime="23:30"
                onChange={(value) => set("dueDate", value)}
              />
            </div>
          </div>
        </section>
      </div>

      <div className="flex flex-col gap-6">
        <fieldset className="rounded-xl border bg-muted/40 p-3">
          <legend className="rounded-lg border bg-card px-3 py-1 text-sm font-medium">Remind students</legend>
          <div className="flex items-center gap-2">
            <Checkbox
              id={idFor("remind-start")}
              checked={draft.remindAtStart && !!draft.startDate}
              disabled={!draft.startDate}
              onCheckedChange={(checked) => set("remindAtStart", checked === true)}
            />
            <Label htmlFor={idFor("remind-start")} className="font-normal">
              When it starts
            </Label>
          </div>
          <div className="mt-3 grid gap-3">
            {REMINDER_OPTIONS.map((option) => (
              <div key={option.value} className="flex items-center gap-2">
                <Checkbox
                  id={idFor(option.value)}
                  checked={draft.remindBefore.includes(option.value) && !!draft.dueDate}
                  disabled={!draft.dueDate}
                  onCheckedChange={(checked) => toggleBefore(option.value, checked === true)}
                />
                <Label htmlFor={idFor(option.value)} className="font-normal">
                  {option.label}
                </Label>
              </div>
            ))}
          </div>
        </fieldset>
      </div>
    </div>
    </CollapsibleCard>
  );
}

// A reading draft changes on every keystroke while editing it. Only cards that
// actually link that reading need their resolved reading objects to update; the
// "Link existing" menu reads the current list lazily when it opens.
function sameDraftList(prev: Draft[] | undefined, next: Draft[] | undefined): boolean {
  if (prev === next) return true;
  if (!prev || !next || prev.length !== next.length) return false;
  return prev.every((draft, index) => draft === next[index]);
}

function assignmentCardPropsEqual(prev: Props, next: Props) {
  if (
    prev.draft !== next.draft ||
    prev.units !== next.units ||
    !sameDraftList(prev.lectures, next.lectures) ||
    prev.open !== next.open ||
    prev.status !== next.status ||
    prev.selecting !== next.selecting ||
    prev.selected !== next.selected ||
    prev.canMoveUp !== next.canMoveUp ||
    prev.canMoveDown !== next.canMoveDown ||
    prev.onSelect !== next.onSelect ||
    prev.onOpenChange !== next.onOpenChange ||
    prev.onChange !== next.onChange ||
    prev.onMove !== next.onMove ||
    prev.onRemove !== next.onRemove ||
    prev.onAddReading !== next.onAddReading ||
    prev.onLinkReading !== next.onLinkReading ||
    prev.onUnlinkReading !== next.onUnlinkReading ||
    prev.getReadings !== next.getReadings
  ) {
    return false;
  }
  if (prev.readings === next.readings) return true;
  const prevByKey = new Map(prev.readings.map((reading) => [reading.key, reading]));
  const nextByKey = new Map(next.readings.map((reading) => [reading.key, reading]));
  return next.draft.readingIds.every((key) => prevByKey.get(key) === nextByKey.get(key));
}

export default memo(AssignmentCard, assignmentCardPropsEqual);
