import { describe, expect, test } from "bun:test";
import { fromLocalInput, newDraft, planSave, toDraft, toFields, toLocalInput } from "./drafts";
import type { AssignmentDto } from "@shared/model";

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
};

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
});

describe("toFields", () => {
  test("trims the title and turns blank text into null", () => {
    const d = { ...toDraft(saved), title: "  Chapter 2 ", description: "  ", link: "" };
    const f = toFields(d);
    expect(f.title).toBe("Chapter 2");
    expect(f.description).toBeNull();
    expect(f.link).toBeNull();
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
