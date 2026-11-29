import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Checkbox } from "@/components/ui/Checkbox";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { REMINDER_OPTIONS, type Draft } from "@/lib/drafts";
import type { Kind, ReminderBefore } from "@/lib/types";

const KINDS: Kind[] = ["reading", "homework", "project"];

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

  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <div className="flex items-end gap-3">
          <div className="flex flex-1 flex-col gap-2">
            <Label htmlFor={idFor("title")}>Title</Label>
            <Input id={idFor("title")} value={draft.title} onChange={(e) => set("title", e.target.value)} />
          </div>
          <div className="flex flex-col gap-2">
            <Label>Type</Label>
            <Select value={draft.kind} onValueChange={(v) => set("kind", v as Kind)}>
              <SelectTrigger className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {KINDS.map((k) => (
                  <SelectItem key={k} value={k}>
                    {k}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button variant="ghost" size="icon" onClick={onRemove} aria-label="Remove assignment">
            <Trash2 />
          </Button>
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
          <Input id={idFor("link")} value={draft.link} onChange={(e) => set("link", e.target.value)} />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor={idFor("start")}>Starts</Label>
            <Input
              id={idFor("start")}
              type="datetime-local"
              value={draft.startDate}
              onChange={(e) => set("startDate", e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={idFor("due")}>Due</Label>
            <Input
              id={idFor("due")}
              type="datetime-local"
              value={draft.dueDate}
              onChange={(e) => set("dueDate", e.target.value)}
            />
          </div>
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">Remind students</legend>
          <div className="flex items-center gap-2">
            <Checkbox
              id={idFor("remind-start")}
              checked={draft.remindAtStart && !!draft.startDate}
              disabled={!draft.startDate}
              onCheckedChange={(c) => set("remindAtStart", c === true)}
            />
            <Label htmlFor={idFor("remind-start")} className="font-normal">
              When it starts{!draft.startDate && " (set a start date)"}
            </Label>
          </div>
          {REMINDER_OPTIONS.map((o) => (
            <div key={o.value} className="flex items-center gap-2">
              <Checkbox
                id={idFor(o.value)}
                checked={draft.remindBefore.includes(o.value) && !!draft.dueDate}
                disabled={!draft.dueDate}
                onCheckedChange={(c) => toggleBefore(o.value, c === true)}
              />
              <Label htmlFor={idFor(o.value)} className="font-normal">
                {o.label}
                {!draft.dueDate && o.value === "1w" && " (set a due date)"}
              </Label>
            </div>
          ))}
        </fieldset>
      </CardContent>
    </Card>
  );
}
