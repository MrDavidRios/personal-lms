import { describe, expect, test } from "bun:test";
import {
  applyUnit,
  fromLocalInput,
  newDraft,
  newUnitDraft,
  planSave,
  planUnitSave,
  removeDrafts,
  toDraft,
  snapToHalfHour,
  toFields,
  toLocalInput,
  toUnitDraft,
} from "./drafts";
import type { AssignmentDto, UnitDto } from "@shared/model";

const saved: AssignmentDto = {
  id: "a1",
  title: "Chapter 1",
  description: null,
  resources: [],
  kind: "reading",
  startDate: "2026-12-01T15:00:00.000Z",
  dueDate: "2026-12-05T15:00:00.000Z",
  remindAtStart: true,
  remindBefore: ["24h"],
  hidden: false,
  extra: false,
  position: 0,
  unitId: null,
  unitIds: [],
  lectureIds: [],
  readingIds: [],
  state: null,
};

const savedUnit: UnitDto = { id: "t1", title: "Fractions", position: 0 };

describe("newDraft", () => {
  test("defaults to a homework with the 24h reminder", () => {
    const d = newDraft();
    expect(d.kind).toBe("homework");
    expect(d.remindBefore).toEqual(["24h"]);
    expect(d.id).toBeNull();
  });

  test("uses the kind of the active tab", () => {
    expect(newDraft("lecture").kind).toBe("lecture");
    expect(newDraft("project").kind).toBe("project");
  });

  test("starts a reading as an unscheduled child", () => {
    const d = newDraft("reading", "t1");
    expect(d.kind).toBe("reading");
    expect(d.unitKey).toBeNull();
    expect(d.remindBefore).toEqual([]);
  });

  test("starts uncategorized with no linked readings", () => {
    const d = newDraft();
    expect(d.unitKey).toBeNull();
    expect(d.readingIds).toEqual([]);
  });
});

describe("toFields", () => {
  test("trims the title and turns blank text into null", () => {
    const d = { ...toDraft(saved), title: "  Chapter 2 ", description: "  " };
    const f = toFields(d);
    expect(f.title).toBe("Chapter 2");
    expect(f.description).toBeNull();
  });

  test("includes the unit and sorted reading links", () => {
    const d = { ...toDraft(saved), kind: "homework" as const, unitKey: "t1", readingIds: ["r2", "r1", "r2"] };
    const f = toFields(d);
    expect(f.unitId).toBe("t1");
    expect(f.readingIds).toEqual(["r1", "r2"]);
  });

  test("exams link units and lectures and resolve draft keys to ids", () => {
    const d = {
      ...toDraft(saved),
      kind: "exam" as const,
      unitIds: ["unit-key", "t-saved"],
      lectureIds: ["lecture-key", "l-saved"],
    };
    const f = toFields(
      d,
      null,
      (ref) => ref,
      (ref) => (ref === "unit-key" ? "t-created" : ref),
      (ref) => (ref === "lecture-key" ? "l-created" : ref),
    );
    expect(f.unitIds).toEqual(["t-created", "t-saved"]);
    expect(f.lectureIds).toEqual(["l-created", "l-saved"]);
  });

  test("non-exams never send unit or lecture associations", () => {
    const d = { ...toDraft(saved), kind: "homework" as const, unitIds: ["t1"], lectureIds: ["l1"] };
    expect(toFields(d).unitIds).toEqual([]);
    expect(toFields(d).lectureIds).toEqual([]);
  });

  test("lectures can link readings and resolve draft keys to ids", () => {
    const d = { ...toDraft(saved), kind: "lecture" as const, readingIds: ["draft-key", "saved-id"] };
    const f = toFields(d, null, (ref) => (ref === "draft-key" ? "created-id" : ref));
    expect(f.readingIds).toEqual(["created-id", "saved-id"]);
  });

  test("readings never link to other readings and have no schedule or unit", () => {
    const d = { ...toDraft(saved), unitKey: "t1", readingIds: ["r1"] };
    const f = toFields(d);
    expect(f.readingIds).toEqual([]);
    expect(f.unitId).toBeNull();
    expect(f.startDate).toBeNull();
    expect(f.dueDate).toBeNull();
    expect(f.remindAtStart).toBe(false);
    expect(f.remindBefore).toEqual([]);
  });

  test("trims resources and drops blank ones", () => {
    const d = {
      ...toDraft(saved),
      kind: "lecture" as const,
      resources: [
        { label: " Notes ", url: " https://example.com/notes " },
        { label: "", url: "https://example.com/blank-label" },
        { label: "Blank URL", url: "  " },
      ],
    };
    expect(toFields(d).resources).toEqual([
      { label: "Notes", url: "https://example.com/notes" },
    ]);
  });

  test("readings keep their resource link", () => {
    const d = {
      ...toDraft(saved),
      resources: [{ label: "Resource", url: "https://example.com/notes" }],
    };
    expect(toFields(d).resources).toEqual([
      { label: "Resource", url: "https://example.com/notes" },
    ]);
  });

  test("sends hidden only for non-reading items", () => {
    expect(toFields({ ...toDraft(saved), kind: "lecture" as const, hidden: true }).hidden).toBe(true);
    expect(toFields({ ...toDraft(saved), kind: "reading" as const, hidden: true }).hidden).toBe(false);
  });

  test("sends extra only for non-reading items", () => {
    expect(toDraft({ ...saved, extra: true }).extra).toBe(true);
    expect(toFields({ ...toDraft(saved), kind: "lecture" as const, extra: true }).extra).toBe(true);
    expect(toFields({ ...toDraft(saved), kind: "reading" as const, extra: true }).extra).toBe(false);
  });

  test("drops reminders that need a date the draft does not have", () => {
    const d = { ...toDraft(saved), startDate: "", dueDate: "" };
    const f = toFields(d);
    expect(f.remindAtStart).toBe(false);
    expect(f.remindBefore).toEqual([]);
    expect(f.startDate).toBeNull();
    expect(f.dueDate).toBeNull();
  });
});

describe("local datetime inputs", () => {
  test("round-trips an instant at minute precision", () => {
    expect(fromLocalInput(toLocalInput("2026-12-05T15:00:00.000Z"))).toBe("2026-12-05T15:00:00.000Z");
  });
  test("blank means no date", () => {
    expect(fromLocalInput("")).toBeNull();
    expect(toLocalInput(null)).toBe("");
  });
  test("snaps to the nearest half hour", () => {
    expect(snapToHalfHour("2026-12-05T15:07")).toBe("2026-12-05T15:00");
    expect(snapToHalfHour("2026-12-05T15:22")).toBe("2026-12-05T15:30");
    expect(snapToHalfHour("2026-12-05T15:48")).toBe("2026-12-05T16:00");
  });
});

describe("units", () => {
  test("round-trips a saved unit", () => {
    expect(toUnitDraft(savedUnit)).toEqual({ key: "t1", id: "t1", title: "Fractions", position: 0 });
  });

  test("plans creates, renames, and removals", () => {
    const added = newUnitDraft(1);
    const renamed = { ...toUnitDraft(savedUnit), title: "Fractions & decimals" };
    expect(planUnitSave([renamed, added], [savedUnit])).toEqual({
      create: [added],
      update: [renamed],
      remove: [],
    });
    expect(planUnitSave([], [savedUnit]).remove).toEqual([savedUnit]);
  });
});

describe("planSave", () => {
  test("an untouched draft produces no work", () => {
    expect(planSave([toDraft(saved)], [saved])).toEqual({ create: [], update: [], remove: [] });
  });

  test("a changed draft is an update", () => {
    const changed = { ...toDraft(saved), title: "Chapter 1 (revised)" };
    const plan = planSave([changed], [saved]);
    expect(plan.update).toEqual([changed]);
    expect(plan.create).toEqual([]);
    expect(plan.remove).toEqual([]);
  });

  test("a draft without an id is a create", () => {
    const fresh = { ...newDraft(), title: "New" };
    expect(planSave([toDraft(saved), fresh], [saved]).create).toEqual([fresh]);
  });

  test("a saved assignment missing from the drafts is a removal", () => {
    expect(planSave([], [saved]).remove).toEqual([saved]);
  });
});

describe("applyUnit", () => {
  test("moves only the selected drafts", () => {
    const savedDraft = toDraft(saved);
    const fresh = { ...newDraft(), unitKey: "t1" };
    const next = applyUnit([savedDraft, fresh], new Set([fresh.key]), "t2");

    expect(next[0]).toBe(savedDraft);
    expect(next[1]?.unitKey).toBe("t2");
    // The original list is not mutated.
    expect(fresh.unitKey).toBe("t1");
  });

  test("null moves a selection back to no unit", () => {
    const fresh = { ...newDraft(), unitKey: "t1" };
    expect(applyUnit([fresh], new Set([fresh.key]), null)[0]?.unitKey).toBeNull();
  });
});

describe("removeDrafts", () => {
  const reading = (id: string, title: string): AssignmentDto => ({
    ...saved,
    id,
    title,
    kind: "reading",
    readingIds: [],
  });

  test("removing one reading drops only that link", () => {
    const essay: AssignmentDto = { ...saved, id: "a2", kind: "homework", readingIds: ["r1", "r2"] };
    const next = removeDrafts(
      [reading("r1", "One"), reading("r2", "Two"), essay].map(toDraft),
      new Set(["r1"]),
    );

    expect(next.map((draft) => draft.id)).toEqual(["r2", "a2"]);
    expect(next[1]?.readingIds).toEqual(["r2"]);
  });

  test("removing several readings clears every removed link at once", () => {
    const essay: AssignmentDto = { ...saved, id: "a2", kind: "homework", readingIds: ["r1", "r2"] };
    const next = removeDrafts(
      [reading("r1", "One"), reading("r2", "Two"), essay].map(toDraft),
      new Set(["r1", "r2"]),
    );

    expect(next).toHaveLength(1);
    expect(next[0]?.readingIds).toEqual([]);
  });

  test("an unsaved draft can be removed by key", () => {
    const fresh = { ...newDraft(), title: "Draft" };
    expect(removeDrafts([toDraft(saved), fresh], new Set([fresh.key]))).toEqual([toDraft(saved)]);
  });
});
