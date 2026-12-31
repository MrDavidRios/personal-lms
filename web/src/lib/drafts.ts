import {
  REMINDER_BEFORE_VALUES,
  type AssignmentDto,
  type AssignmentFields,
  type AssignmentKind,
  type ReminderBefore,
  type TopicDto,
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
export type TopicDraft = {
  key: string; // stable React key, or the saved topic id
  id?: string;
  title: string;
  position: number;
};

// How a draft differs from the saved course: it will be created, or it changed.
export type DraftStatus = "new" | "edited";

export type Draft = {
  key: string; // stable React key, also for unsaved drafts
  id?: string; // set once the assignment exists on the server
  title: string;
  kind: AssignmentKind;
  topicKey: string | null;
  readingIds: string[];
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

// The native datetime-local picker advances from the current value. Snap edits
// to the nearest half hour so subsequent steps are always :00 or :30.
export function snapToHalfHour(value: string): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  const minutes = date.getMinutes();
  if (minutes < 15) {
    date.setMinutes(0, 0, 0);
  } else if (minutes < 45) {
    date.setMinutes(30, 0, 0);
  } else {
    date.setMinutes(0, 0, 0);
    date.setHours(date.getHours() + 1);
  }
  return toLocalInput(date.toISOString());
}

export function newDraft(kind: AssignmentKind = "homework", topicKey: string | null = null): Draft {
  return {
    key: crypto.randomUUID(),
    title: "",
    kind,
    topicKey: kind === "reading" ? null : topicKey,
    readingIds: [],
    description: "",
    link: "",
    startDate: "",
    dueDate: "",
    remindAtStart: false,
    remindBefore: kind === "reading" ? [] : ["24h"],
  };
}

export function newTopicDraft(position: number): TopicDraft {
  return { key: crypto.randomUUID(), title: "", position };
}

export function toTopicDraft(t: TopicDto): TopicDraft {
  return { key: t.id, id: t.id, title: t.title, position: t.position };
}

// Bulk edits address drafts by key, so saved and unsaved assignments can be
// mixed in one selection. `null` means "No topic".
export function applyTopic(
  drafts: Draft[],
  keys: ReadonlySet<string>,
  topicKey: string | null,
): Draft[] {
  return drafts.map((draft) => (keys.has(draft.key) ? { ...draft, topicKey } : draft));
}

// Removed readings must disappear from every other draft's reading list too.
// Collect the ids first: removing two readings at once would otherwise leave
// the second one linked from drafts that referenced it.
export function removeDrafts(drafts: Draft[], keys: ReadonlySet<string>): Draft[] {
  const removedReadingIds = new Set(
    drafts.flatMap((draft) => (keys.has(draft.key) && draft.id !== undefined ? [draft.id] : [])),
  );
  return drafts
    .filter((draft) => !keys.has(draft.key))
    .map((draft) =>
      draft.readingIds.some((id) => removedReadingIds.has(id))
        ? { ...draft, readingIds: draft.readingIds.filter((id) => !removedReadingIds.has(id)) }
        : draft,
    );
}

export function toDraft(a: AssignmentDto): Draft {
  return {
    key: a.id,
    id: a.id,
    title: a.title,
    kind: a.kind,
    topicKey: a.topicId,
    readingIds: [...a.readingIds].sort(),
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
//
// Draft reading links hold reading draft keys; saved readings use their id as
// key, and a just-added reading is resolved to its new id on save.
export function toFields(
  d: Draft,
  topicId: string | null = d.topicKey,
  readingIdFor: (ref: string) => string = (ref) => ref,
): AssignmentFields {
  const isReading = d.kind === "reading";
  const startDate = isReading ? null : fromLocalInput(d.startDate);
  const dueDate = isReading ? null : fromLocalInput(d.dueDate);
  return {
    title: d.title.trim(),
    kind: d.kind,
    topicId: isReading ? null : topicId,
    readingIds: isReading
      ? []
      : [...new Set(d.readingIds.map(readingIdFor))].sort(),
    description: d.description.trim() || null,
    link: d.link.trim() || null,
    startDate,
    dueDate,
    remindAtStart: startDate ? d.remindAtStart : false,
    remindBefore: dueDate ? REMINDER_BEFORE_VALUES.filter((v) => d.remindBefore.includes(v)) : [],
  };
}

function topicFields(t: TopicDraft) {
  return { title: t.title.trim(), position: t.position };
}

export function planTopicSave(drafts: TopicDraft[], saved: TopicDto[]) {
  const savedById = new Map(saved.map((topic) => [topic.id, topic]));
  const keep = new Set(drafts.map((topic) => topic.id));
  return {
    create: drafts.filter((topic) => !topic.id),
    update: drafts.filter((topic) => {
      const original = topic.id ? savedById.get(topic.id) : undefined;
      return original && JSON.stringify(topicFields(topic)) !== JSON.stringify(topicFields(toTopicDraft(original)));
    }),
    remove: saved.filter((topic) => !keep.has(topic.id)),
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
