import { MoreHorizontal, Trash2 } from "lucide-react";
import { memo } from "react";
import { DropdownMenu } from "radix-ui";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { CollapsibleCard } from "@/components/CollapsibleCard";
import { Checkbox } from "@/components/ui/Checkbox";
import { DateTimePicker } from "@/components/ui/DateTimePicker";
import { EditableText } from "@/components/ui/EditableText";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { REMINDER_OPTIONS, type Draft, type DraftStatus, type TopicDraft } from "@/lib/drafts";
import type { ReminderBefore } from "@shared/model";
type Props = {
  draft: Draft;
  topics: TopicDraft[];
  readings: { id: string; title: string }[];
  open?: boolean;
  status?: DraftStatus;
  onOpenChange?: (key: string, open: boolean) => void;
  onChange: (key: string, draft: Draft) => void;
  onRemove: (key: string) => void;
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
  reading: "Reading title",
  homework: "Assignment title",
  project: "Project title",
};

function AssignmentCard({ draft, topics, readings, open, status, onOpenChange, onChange, onRemove }: Props) {
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => onChange(draft.key, { ...draft, [key]: value });
  const idFor = (name: string) => `${draft.key}-${name}`;
  const untitled =
    draft.kind === "reading" ? "Untitled reading" : draft.kind === "project" ? "Untitled project" : "Untitled assignment";

  function toggleBefore(value: ReminderBefore, on: boolean) {
    set("remindBefore", on ? [...draft.remindBefore, value] : draft.remindBefore.filter((v) => v !== value));
  }

  function toggleReading(id: string, on: boolean) {
    set(
      "readingIds",
      on ? [...new Set([...draft.readingIds, id])] : draft.readingIds.filter((readingId) => readingId !== id),
    );
  }

  return (
    <CollapsibleCard
      title={untitled}
      titleField={
        <EditableText
          value={draft.title}
          onChange={(value) => set("title", value)}
          placeholder={untitled}
          aria-label={TITLE_LABELS[draft.kind]}
        />
      }
      toggleLabel={`${open ? "Collapse" : "Expand"} ${draft.title.trim() || untitled}`}
      meta={
        status ? (
          <Badge variant={status === "new" ? "default" : "outline"} title={STATUS_HINTS[status]}>
            {STATUS_LABELS[status]}
          </Badge>
        ) : undefined
      }
      defaultOpen
      open={open}
      onOpenChange={onOpenChange && ((next) => onOpenChange(draft.key, next))}
      contentClassName="gap-6"
      action={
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
                <Trash2 aria-hidden="true" className="size-4" /> Remove assignment
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      }
    >
        <section className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor={idFor("description")}>Description</Label>
            <Textarea
              id={idFor("description")}
              value={draft.description}
              onChange={(e) => set("description", e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={idFor("link")}>Link</Label>
            <Input
              id={idFor("link")}
              type="url"
              inputMode="url"
              placeholder="https://"
              value={draft.link}
              onChange={(e) => set("link", e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={idFor("topic")}>Topic</Label>
            <Select
              value={draft.topicKey ?? "__none"}
              onValueChange={(value) => set("topicKey", value === "__none" ? null : value)}
            >
              <SelectTrigger id={idFor("topic")} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none">No topic</SelectItem>
                {topics.map((topic) => (
                  <SelectItem key={topic.key} value={topic.key}>
                    {topic.title.trim() || "Untitled topic"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </section>

        {draft.kind !== "reading" && (
          <fieldset className="rounded-xl border bg-muted/40 p-3">
            <legend className="rounded-lg border bg-card px-3 py-1 text-sm font-medium">Readings</legend>
            {readings.length === 0 ? (
              <p className="text-xs text-muted-foreground">Add and save a reading first.</p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {readings.map((reading) => (
                  <div key={reading.id} className="flex items-center gap-2">
                    <Checkbox
                      id={idFor(`reading-${reading.id}`)}
                      checked={draft.readingIds.includes(reading.id)}
                      onCheckedChange={(checked) => toggleReading(reading.id, checked === true)}
                    />
                    <Label htmlFor={idFor(`reading-${reading.id}`)} className="font-normal">
                      {reading.title}
                    </Label>
                  </div>
                ))}
              </div>
            )}
          </fieldset>
        )}

        <section className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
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
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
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
    </CollapsibleCard>
  );
}

export default memo(AssignmentCard);
