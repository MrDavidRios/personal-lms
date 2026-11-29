import {
  REMINDER_BEFORE_VALUES,
  type AssignmentDto,
  type AssignmentFields,
  type AssignmentKind,
  type ReminderBefore,
} from "@shared/model";

const REMINDER_LABELS: Record<ReminderBefore, string> = {
  "1w": "1 week before",
  "3d": "3 days before",
  "24h": "24 hours before",
  "1h": "1 hour before",
};

// Values come from the shared domain; labels remain a presentation concern.
export const REMINDER_OPTIONS = REMINDER_BEFORE_VALUES.map((value) => ({
  value,
  label: REMINDER_LABELS[value],
}));

// Form state for one assignment. Dates are datetime-local strings ("" = none).
export type Draft = {
  key: string; // stable React key, also for unsaved drafts
  id?: string; // set once the assignment exists on the server
  title: string;
  kind: AssignmentKind;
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

export function newDraft(kind: AssignmentKind = "homework"): Draft {
  return {
    key: crypto.randomUUID(),
    title: "",
    kind,
    description: "",
    link: "",
    startDate: "",
    dueDate: "",
    remindAtStart: false,
    remindBefore: ["24h"],
  };
}

export function toDraft(a: AssignmentDto): Draft {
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
    remindBefore: dueDate ? REMINDER_BEFORE_VALUES.filter((v) => d.remindBefore.includes(v)) : [],
  };
}

export function planSave(drafts: Draft[], saved: AssignmentDto[]) {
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
