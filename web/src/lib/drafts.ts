import {
  REMINDER_BEFORE_VALUES,
  type AssignmentDto,
  type AssignmentFields,
  type AssignmentKind,
  type AssignmentResource,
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
// A null id means the topic has never been saved; a string id means it exists on
// the server. Splitting the union keeps update plans free of missing-id checks.
type TopicDraftContent = {
  key: string; // stable React key, or the saved topic id
  title: string;
  position: number;
};
export type NewTopicDraft = TopicDraftContent & { id: null };
export type SavedTopicDraft = TopicDraftContent & { id: string };
export type TopicDraft = NewTopicDraft | SavedTopicDraft;

// How a draft differs from the saved course: it will be created, or it changed.
export type DraftStatus = "new" | "edited";

type DraftContent = {
  key: string; // stable React key, also for unsaved drafts
  title: string;
  kind: AssignmentKind;
  topicKey: string | null;
  /** Topics and lectures an exam covers, keyed like drafts. */
  topicIds: string[];
  lectureIds: string[];
  readingIds: string[];
  description: string;
  resources: AssignmentResource[];
  startDate: string;
  dueDate: string;
  remindAtStart: boolean;
  remindBefore: ReminderBefore[];
  hidden: boolean;
};
export type NewDraft = DraftContent & { id: null };
export type SavedDraft = DraftContent & { id: string };
export type Draft = NewDraft | SavedDraft;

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

export function newDraft(kind: AssignmentKind = "homework", topicKey: string | null = null): NewDraft {
  return {
    key: crypto.randomUUID(),
    id: null,
    title: "",
    kind,
    topicKey: kind === "reading" ? null : topicKey,
    topicIds: [],
    lectureIds: [],
    readingIds: [],
    description: "",
    resources: [],
    startDate: "",
    dueDate: "",
    remindAtStart: false,
    remindBefore: kind === "reading" ? [] : ["24h"],
    hidden: false,
  };
}

export function newTopicDraft(position: number): NewTopicDraft {
  return { key: crypto.randomUUID(), id: null, title: "", position };
}

export function toTopicDraft(t: TopicDto): SavedTopicDraft {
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
  const removedIds = new Set(
    drafts.flatMap((draft) => (keys.has(draft.key) && draft.id !== null ? [draft.id] : [])),
  );
  const isRemoved = (ref: string) => keys.has(ref) || removedIds.has(ref);
  return drafts
    .filter((draft) => !keys.has(draft.key))
    .map((draft) => {
      const readingIds = draft.readingIds.filter((ref) => !isRemoved(ref));
      const lectureIds = draft.lectureIds.filter((ref) => !isRemoved(ref));
      if (readingIds.length === draft.readingIds.length && lectureIds.length === draft.lectureIds.length) {
        return draft;
      }
      return { ...draft, readingIds, lectureIds };
    });
}

export function toDraft(a: AssignmentDto): SavedDraft {
  return {
    key: a.id,
    id: a.id,
    title: a.title,
    kind: a.kind,
    topicKey: a.topicId,
    topicIds: [...a.topicIds].sort(),
    lectureIds: [...a.lectureIds].sort(),
    readingIds: [...a.readingIds].sort(),
    description: a.description ?? "",
    resources: a.resources.map((resource) => ({ ...resource })),
    startDate: toLocalInput(a.startDate),
    dueDate: toLocalInput(a.dueDate),
    remindAtStart: a.remindAtStart,
    remindBefore: a.remindBefore,
    hidden: a.hidden,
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
  topicLinkFor: (ref: string) => string = (ref) => ref,
  lectureIdFor: (ref: string) => string = (ref) => ref,
): AssignmentFields {
  const isReading = d.kind === "reading";
  const isExam = d.kind === "exam";
  const startDate = isReading ? null : fromLocalInput(d.startDate);
  const dueDate = isReading ? null : fromLocalInput(d.dueDate);
  return {
    title: d.title.trim(),
    kind: d.kind,
    topicId: isReading ? null : topicId,
    topicIds: isExam ? [...new Set(d.topicIds.map(topicLinkFor))].sort() : [],
    lectureIds: isExam ? [...new Set(d.lectureIds.map(lectureIdFor))].sort() : [],
    readingIds: isReading
      ? []
      : [...new Set(d.readingIds.map(readingIdFor))].sort(),
    description: d.description.trim() || null,
    resources: d.resources
      .map((resource) => ({ label: resource.label.trim(), url: resource.url.trim() }))
      .filter((resource) => resource.label && resource.url),
    startDate,
    dueDate,
    remindAtStart: startDate ? d.remindAtStart : false,
    remindBefore: dueDate ? REMINDER_BEFORE_VALUES.filter((v) => d.remindBefore.includes(v)) : [],
    hidden: isReading ? false : d.hidden,
  };
}

function topicFields(t: TopicDraft) {
  return { title: t.title.trim(), position: t.position };
}

export function planTopicSave(drafts: TopicDraft[], saved: TopicDto[]) {
  const savedById = new Map(saved.map((topic) => [topic.id, topic]));
  const keep = new Set(drafts.flatMap((topic) => (topic.id === null ? [] : [topic.id])));
  const create: NewTopicDraft[] = [];
  const update: SavedTopicDraft[] = [];
  for (const topic of drafts) {
    if (topic.id === null) {
      create.push(topic);
      continue;
    }
    const original = savedById.get(topic.id);
    if (original && JSON.stringify(topicFields(topic)) !== JSON.stringify(topicFields(toTopicDraft(original)))) {
      update.push(topic);
    }
  }
  return { create, update, remove: saved.filter((topic) => !keep.has(topic.id)) };
}

export function planSave(drafts: Draft[], saved: AssignmentDto[]) {
  const savedById = new Map(saved.map((a) => [a.id, a]));
  const keep = new Set(drafts.flatMap((draft) => (draft.id === null ? [] : [draft.id])));
  const create: NewDraft[] = [];
  const update: SavedDraft[] = [];
  for (const draft of drafts) {
    if (draft.id === null) {
      create.push(draft);
      continue;
    }
    const original = savedById.get(draft.id);
    if (original && JSON.stringify(toFields(draft)) !== JSON.stringify(toFields(toDraft(original)))) {
      update.push(draft);
    }
  }
  return { create, update, remove: saved.filter((a) => !keep.has(a.id)) };
}
