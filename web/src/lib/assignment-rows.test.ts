import { describe, expect, test } from "bun:test";
import { buildRows } from "./assignment-rows";
import { newDraft, newUnitDraft, type Draft, type UnitDraft } from "./drafts";

function draft(overrides: Partial<Draft> & { key: string }): Draft {
  return { ...newDraft("lecture", null), title: overrides.key, ...overrides, id: null, kind: overrides.kind ?? "lecture" };
}

function unit(key: string, title: string): UnitDraft {
  return { ...newUnitDraft(0), key, id: key, title };
}

describe("buildRows", () => {
  test("puts a header before each non-empty unit group and flags the last card", () => {
    const rows = buildRows(
      [draft({ key: "a", unitKey: "t1" }), draft({ key: "b", unitKey: "t1" })],
      [unit("t1", "Circuits")],
    );

    expect(rows.map((row) => row.key)).toEqual(["header-unit-t1", "a", "b"]);
    expect(rows[0]).toMatchObject({ type: "header", title: "Unit 1: Circuits", draftKeys: ["a", "b"] });
    expect(rows[1]).toMatchObject({ type: "card", lastInGroup: false });
    expect(rows[2]).toMatchObject({ type: "card", lastInGroup: true });
  });

  test("skips empty units and collects unassigned or orphaned drafts under Uncategorized", () => {
    const rows = buildRows(
      [
        draft({ key: "a", unitKey: "t1" }),
        draft({ key: "b", unitKey: null }),
        draft({ key: "c", unitKey: "gone" }),
      ],
      [unit("t1", "Circuits"), unit("t2", "Empty")],
    );

    expect(rows.map((row) => row.key)).toEqual(["header-unit-t1", "a", "header-uncategorized", "b", "c"]);
    expect(rows[2]).toMatchObject({ type: "header", title: "Uncategorized", draftKeys: ["b", "c"] });
  });

  test("leaves the uncategorized header untitled when the course has no units", () => {
    const rows = buildRows([draft({ key: "a", unitKey: null })], []);

    expect(rows[0]).toMatchObject({ type: "header", title: null, draftKeys: ["a"] });
    expect(rows[1]).toMatchObject({ type: "card", key: "a", lastInGroup: true });
  });
});
