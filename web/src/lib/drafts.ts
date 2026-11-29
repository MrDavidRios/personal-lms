import type { AssignmentFields } from "./api";
import type { Assignment, Kind, ReminderBefore } from "./types";

export const REMINDER_OPTIONS: { value: ReminderBefore; label: string }[] = [
  { value: "1w", label: "1 week before" },
  { value: "3d", label: "3 days before" },
  { value: "24h", label: "24 hours before" },
  { value: "1h", label: "1 hour before" },
];

// Form state for one assignment. Dates are `datetime-local` strings ("" = none).
export type Draft = {
  key: string; // stable React key, also for unsaved drafts
  id?: string; // set once the assignment exists on the server
  title: string;
  kind: Kind;
  description: string;
  link: string;
  startDate: string;
  dueDate: string;
  remindAtStart: boolean;
  remindBefore: ReminderBefore[];
};

const pad = (n: number) => String(n).padStart(2, "0");

export function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalInput(value: string): string | null {
  return value ? new Date(value).toISOString() : null;
}

export function newDraft(): Draft {
  return {
    key: crypto.randomUUID(),
    title: "",
    kind: "homework",
    description: "",
    link: "",
    startDate: "",
    dueDate: "",
    remindAtStart: false,
    remindBefore: ["24h"],
  };
}

export function toDraft(a: Assignment): Draft {
  return {
    key: a.id,
    id: a.id,
    title: a.title,
    kind: a.kind,
    description: a.description ?? "",
    link: a.link ?? "",
    startDate: toLocalInput(a.startDate),
    dueDate: toLocalInput(a.dueDate),
    remindAtStart: a.remindAtStart,
    remindBefore: a.remindBefore,
  };
}

// What gets sent to the API. Reminders that depend on a missing date are dropped,
// so the server never rejects a draft the form let the teacher build.
export function toFields(d: Draft): AssignmentFields {
  const startDate = fromLocalInput(d.startDate);
  const dueDate = fromLocalInput(d.dueDate);
  return {
    title: d.title.trim(),
    kind: d.kind,
    description: d.description.trim() || null,
    link: d.link.trim() || null,
    startDate,
    dueDate,
    remindAtStart: startDate ? d.remindAtStart : false,
    remindBefore: dueDate ? REMINDER_OPTIONS.map((o) => o.value).filter((v) => d.remindBefore.includes(v)) : [],
  };
}

export function planSave(drafts: Draft[], saved: Assignment[]) {
  const savedById = new Map(saved.map((a) => [a.id, a]));
  const keep = new Set(drafts.map((d) => d.id));
  return {
    create: drafts.filter((d) => !d.id),
    update: drafts.filter((d) => {
      const original = d.id ? savedById.get(d.id) : undefined;
      return original && JSON.stringify(toFields(d)) !== JSON.stringify(toFields(toDraft(original)));
    }),
    remove: saved.filter((a) => !keep.has(a.id)),
  };
}
