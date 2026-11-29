import { describe, expect, test } from "bun:test";
import {
  fromLocalInput,
  newDraft,
  newTopicDraft,
  planSave,
  planTopicSave,
  toDraft,
  snapToHalfHour,
  toFields,
  toLocalInput,
  toTopicDraft,
} from "./drafts";
import type { AssignmentDto, TopicDto } from "@shared/model";

const saved: AssignmentDto = {
  id: "a1",
  title: "Chapter 1",
  description: null,
  link: null,
  kind: "reading",
  startDate: "2026-12-01T15:00:00.000Z",
  dueDate: "2026-12-05T15:00:00.000Z",
  remindAtStart: true,
  remindBefore: ["24h"],
  topicId: null,
  readingIds: [],
};

const savedTopic: TopicDto = { id: "t1", title: "Fractions", position: 0 };

describe("newDraft", () => {
  test("defaults to a homework with the 24h reminder", () => {
    const d = newDraft();
    expect(d.kind).toBe("homework");
    expect(d.remindBefore).toEqual(["24h"]);
    expect(d.id).toBeUndefined();
  });

  test("uses the kind of the active tab", () => {
    expect(newDraft("reading").kind).toBe("reading");
    expect(newDraft("project").kind).toBe("project");
  });

  test("starts uncategorized with no linked readings", () => {
    const d = newDraft();
    expect(d.topicKey).toBeNull();
    expect(d.readingIds).toEqual([]);
  });
});

describe("toFields", () => {
  test("trims the title and turns blank text into null", () => {
    const d = { ...toDraft(saved), title: "  Chapter 2 ", description: "  ", link: "" };
    const f = toFields(d);
    expect(f.title).toBe("Chapter 2");
    expect(f.description).toBeNull();
    expect(f.link).toBeNull();
  });

  test("includes the topic and sorted reading links", () => {
    const d = { ...toDraft(saved), kind: "homework" as const, topicKey: "t1", readingIds: ["r2", "r1", "r2"] };
    const f = toFields(d);
    expect(f.topicId).toBe("t1");
    expect(f.readingIds).toEqual(["r1", "r2"]);
  });

  test("readings never link to other readings", () => {
    const d = { ...toDraft(saved), readingIds: ["r1"] };
    expect(toFields(d).readingIds).toEqual([]);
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

describe("topics", () => {
  test("round-trips a saved topic", () => {
    expect(toTopicDraft(savedTopic)).toEqual({ key: "t1", id: "t1", title: "Fractions", position: 0 });
  });

  test("plans creates, renames, and removals", () => {
    const added = newTopicDraft(1);
    const renamed = { ...toTopicDraft(savedTopic), title: "Fractions & decimals" };
    expect(planTopicSave([renamed, added], [savedTopic])).toEqual({
      create: [added],
      update: [renamed],
      remove: [],
    });
    expect(planTopicSave([], [savedTopic]).remove).toEqual([savedTopic]);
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
