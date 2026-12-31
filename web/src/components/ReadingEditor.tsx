import type { ReactNode } from "react";
import { Input } from "@/components/ui/Input";
import type { Draft } from "@/lib/drafts";

type Props = {
  reading: Draft;
  autoFocus?: boolean;
  action?: ReactNode;
  onChange: (key: string, next: Draft) => void;
};

// Compact fields for one reading. Readings have no dates, reminders, topic, or
// progress of their own: they are informational content under a parent.
export function ReadingEditor({ reading, autoFocus, action, onChange }: Props) {
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    onChange(reading.key, { ...reading, [key]: value });

  const url = reading.resources[0]?.url ?? "";
  const setUrl = (next: string) =>
    set("resources", next ? [{ label: reading.resources[0]?.label || "Resource", url: next }] : []);

  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-card p-3">
      <div className="flex items-center gap-2">
        <Input
          value={reading.title}
          onChange={(e) => set("title", e.target.value)}
          placeholder="Reading title"
          aria-label="Reading title"
          autoFocus={autoFocus}
        />
        {action}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Input
          type="url"
          inputMode="url"
          placeholder="https://"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          aria-label="Reading link"
        />
        <Input
          value={reading.description}
          onChange={(e) => set("description", e.target.value)}
          placeholder="Note (optional)"
          aria-label="Reading note"
        />
      </div>
    </div>
  );
}
