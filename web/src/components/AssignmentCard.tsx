import { MoreHorizontal, Trash2 } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { Button } from "@/components/ui/Button";
import { CollapsibleCard } from "@/components/CollapsibleCard";
import { Checkbox } from "@/components/ui/Checkbox";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { Textarea } from "@/components/ui/Textarea";
import { REMINDER_OPTIONS, type Draft } from "@/lib/drafts";
import type { ReminderBefore } from "@shared/model";

type Props = {
  draft: Draft;
  onChange: (draft: Draft) => void;
  onRemove: () => void;
};

export default function AssignmentCard({ draft, onChange, onRemove }: Props) {
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => onChange({ ...draft, [key]: value });
  const idFor = (name: string) => `${draft.key}-${name}`;

  function toggleBefore(value: ReminderBefore, on: boolean) {
    set("remindBefore", on ? [...draft.remindBefore, value] : draft.remindBefore.filter((v) => v !== value));
  }

  const reminderHelp = !draft.startDate && !draft.dueDate
    ? "Add a start or due date to enable reminders."
    : !draft.startDate
      ? "Add a start date to enable the start reminder."
      : !draft.dueDate
        ? "Add a due date to enable due-date reminders."
        : null;

  return (
    <CollapsibleCard
      title={draft.title.trim() || "Untitled assignment"}
      defaultOpen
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
                onSelect={onRemove}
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
            <Label htmlFor={idFor("title")}>Title</Label>
            <Input id={idFor("title")} value={draft.title} onChange={(e) => set("title", e.target.value)} />
          </div>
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
        </section>

        <section className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor={idFor("start")}>Starts</Label>
              <Input
                id={idFor("start")}
                type="datetime-local"
                step={1800}
                value={draft.startDate}
                onChange={(e) => set("startDate", e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor={idFor("due")}>Due</Label>
              <Input
                id={idFor("due")}
                type="datetime-local"
                step={1800}
                value={draft.dueDate}
                onChange={(e) => set("dueDate", e.target.value)}
              />
            </div>
          </div>
        </section>

        <fieldset
          aria-describedby={reminderHelp ? idFor("reminder-help") : undefined}
          className="rounded-xl border bg-muted/40 p-4 pt-5"
        >
          <legend className="rounded-lg border bg-card px-3 py-1 text-sm font-medium">Remind students</legend>
          {reminderHelp && (
            <p id={idFor("reminder-help")} className="mb-3 text-xs text-muted-foreground">
              {reminderHelp}
            </p>
          )}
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
