import { Check, ChevronDown, EyeOff, Link2, MoreHorizontal, Plus, Trash2, X } from "lucide-react";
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
import { MenuPicker } from "@/components/ui/MenuPicker";
import { Textarea } from "@/components/ui/Textarea";
import { ReadingEditor } from "@/components/ReadingEditor";
import { REMINDER_OPTIONS, type Draft, type DraftStatus, type TopicDraft } from "@/lib/drafts";
import type { ReminderBefore } from "@shared/model";
type Props = {
  draft: Draft;
  topics: TopicDraft[];
  /** Every reading draft in the course, shared between its parent items. */
  readings: Draft[];
  /** Every lecture draft in the course, for exam associations. */
  lectures?: Draft[];
  open: boolean;
  status?: DraftStatus | undefined;
  /** Whether the editor is in bulk-selection mode. */
  selecting?: boolean | undefined;
  selected?: boolean | undefined;
  onSelect?: ((key: string, selected: boolean, range: boolean) => void) | undefined;
  onOpenChange: (key: string, open: boolean) => void;
  onChange: (key: string, draft: Draft) => void;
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

function AssignmentCard({
  draft,
  topics,
  readings,
  lectures = [],
  open,
  status,
  selecting,
  selected,
  onSelect,
  onOpenChange,
  onChange,
  onRemove,
  onAddReading,
  onLinkReading,
  onUnlinkReading,
}: Props) {
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => onChange(draft.key, { ...draft, [key]: value });
  const idFor = (name: string) => `${draft.key}-${name}`;
  const untitled = UNTITLED[draft.kind];
  const readingsByKey = new Map(readings.map((reading) => [reading.key, reading]));
  const linkedReadings = draft.readingIds
    .map((ref) => readingsByKey.get(ref))
    .filter((reading): reading is Draft => Boolean(reading));
  const linkableReadings = readings.filter((reading) => !draft.readingIds.includes(reading.key));
  // Only the collapsed header needs it; the open card already shows the pickers.
  // CourseEditor always controls `open`, so `false` is the reliable collapsed state.
  const collapsedDue = open ? null : dueLabel(draft.dueDate);
  const topicTitle = (topic: TopicDraft) => topic.title.trim() || "Untitled topic";
  const selectedTopic = draft.topicKey ? topics.find((topic) => topic.key === draft.topicKey) : undefined;
  const topicOptions = [
    { value: "__none", label: "No topic" },
    ...topics.map((topic) => ({ value: topic.key, label: topicTitle(topic) })),
  ];
  // A topic key that is no longer in the list reads as "No topic", matching the trigger label.
  const topicValue = selectedTopic ? selectedTopic.key : "__none";

  function toggleBefore(value: ReminderBefore, on: boolean) {
    set("remindBefore", on ? [...draft.remindBefore, value] : draft.remindBefore.filter((v) => v !== value));
  }

  function toggleLink(field: "topicIds" | "lectureIds", ref: string, on: boolean) {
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
        status || (draft.hidden && draft.kind !== "reading") ? (
          <>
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
          <div className="flex flex-col gap-2 sm:w-fit sm:min-w-48">
            <Label htmlFor={idFor("topic")}>Topic</Label>
            <MenuPicker
              value={topicValue}
              onValueChange={(value) => set("topicKey", value === "__none" ? null : value)}
              options={topicOptions}
              align="start"
              contentClassName="min-w-(--radix-dropdown-menu-trigger-width)"
              trigger={
                <Button
                  id={idFor("topic")}
                  type="button"
                  variant="outline"
                  className="group/topic w-full justify-between gap-2 border-input bg-transparent font-normal"
                >
                  <span className="min-w-0 truncate">
                    {selectedTopic ? topicTitle(selectedTopic) : "No topic"}
                  </span>
                  <ChevronDown
                    aria-hidden="true"
                    className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]/topic:rotate-180"
                  />
                </Button>
              }
            />
          </div>
        </section>

        {draft.kind === "exam" && (
          <>
            <fieldset className="flex flex-col gap-2">
              <legend className="text-sm font-medium">Topics covered</legend>
              <MultiSelectDropdown
                label="Topics covered"
                placeholder="Select topics"
                emptyText="Add topics to the course to link them."
                options={topics.map((topic) => ({ key: topic.key, title: topicTitle(topic) }))}
                selected={draft.topicIds}
                onToggle={(key, on) => toggleLink("topicIds", key, on)}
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
              {linkableReadings.length > 0 && (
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
                      <DropdownMenu.Label className="px-2 py-1.5 text-xs font-medium text-muted-foreground">
                        Share an existing reading
                      </DropdownMenu.Label>
                      {linkableReadings.map((reading) => (
                        <DropdownMenu.Item
                          key={reading.key}
                          onSelect={() => onLinkReading?.(draft.key, reading.key)}
                          className="flex cursor-default items-center gap-2 rounded-md px-2 py-2 text-sm whitespace-nowrap outline-none select-none focus:bg-accent focus:text-accent-foreground"
                        >
                          <span className="truncate">{reading.title.trim() || "Untitled reading"}</span>
                        </DropdownMenu.Item>
                      ))}
                    </DropdownMenu.Content>
                  </DropdownMenu.Portal>
                </DropdownMenu.Root>
              )}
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
        {draft.kind !== "reading" && (
          <fieldset className="rounded-xl border bg-muted/40 p-3">
            <legend className="rounded-lg border bg-card px-3 py-1 text-sm font-medium">Visibility</legend>
            <div className="flex items-center gap-2">
              <Checkbox
                id={idFor("hidden")}
                checked={draft.hidden}
                onCheckedChange={(checked) => set("hidden", checked === true)}
              />
              <Label htmlFor={idFor("hidden")} className="font-normal">
                Hide from students
              </Label>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Students won’t see this item, its reminders, or its readings until it is shown again.
            </p>
          </fieldset>
        )}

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

export default memo(AssignmentCard);
