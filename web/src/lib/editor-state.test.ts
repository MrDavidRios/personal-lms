import { describe, expect, test } from "bun:test";
import { planSave, toDraft } from "@/lib/drafts";
import { createEditorState, editorReducer, type EditorSource } from "@/lib/editor-state";
import type { AssignmentDto, CourseDto, UnitDto } from "@shared/model";

const course: CourseDto = {
  id: "c1",
  title: "Old title",
  description: "Old description",
  sourceUrl: null,
  thumbnailUrl: null,
  roles: ["teacher"],
};

const first: AssignmentDto = {
  id: "a1",
  title: "First",
  description: null,
  resources: [],
  kind: "homework",
  startDate: null,
  dueDate: null,
  remindAtStart: false,
  remindBefore: [],
  hidden: false,
  extra: false,
  position: 0,
  unitId: "t1",
  unitIds: [],
  lectureIds: [],
  readingIds: [],
  state: null,
};

const second: AssignmentDto = {
  ...first,
  id: "a2",
  title: "Second",
  position: 1,
  unitId: null,
};

const unit: UnitDto = { id: "t1", title: "Unit", position: 0 };

const source: EditorSource = {
  course,
  assignments: [first, second],
  units: [unit],
};

function draftById(state: ReturnType<typeof createEditorState>, id: string) {
  const draft = state.drafts.find((item) => item.id === id);
  if (!draft) throw new Error(`missing draft ${id}`);
  return draft;
}

describe("editorReducer", () => {
  test("reset replaces details, drafts, and units from a server refresh", () => {
    let state = createEditorState(source);
    state = editorReducer(state, { type: "details/title", value: "Local title" });
    state = editorReducer(state, {
      type: "draft/update",
      key: second.id,
      draft: { ...toDraft(second), title: "Local edit" },
    });
    state = editorReducer(state, {
      type: "reset",
      source: {
        ...source,
        course: { ...course, title: "Server title" },
        assignments: [
          { ...first, title: "Server first" },
          { ...second, title: "Server second" },
        ],
        units: [],
      },
    });

    expect(state.title).toBe("Server title");
    expect(draftById(state, first.id).title).toBe("Server first");
    expect(draftById(state, second.id).title).toBe("Server second");
    expect(state.unitDrafts).toEqual([]);
  });

  test("reset keeps the saving flag while a save refreshes", () => {
    let state = editorReducer(createEditorState(source), { type: "saving/set", saving: true });
    state = editorReducer(state, { type: "reset", source });

    expect(state.saving).toBe(true);
  });

  test("removing a unit clears it from every draft in one action", () => {
    const state = editorReducer(createEditorState(source), { type: "unit/remove", key: unit.id });

    expect(state.unitDrafts).toEqual([]);
    expect(draftById(state, first.id).unitKey).toBeNull();
  });

  test("bulk visibility edits hide and show selected non-reading drafts", () => {
    let state = createEditorState({
      ...source,
      assignments: [...source.assignments, { ...first, id: "r1", title: "Reading", kind: "reading" }],
    });
    state = editorReducer(state, {
      type: "draft/setHidden",
      keys: new Set(["a1", "a2", "r1"]),
      hidden: true,
    });
    expect(draftById(state, "a1").hidden).toBe(true);
    expect(draftById(state, "a2").hidden).toBe(true);
    expect(draftById(state, "r1").hidden).toBe(false);

    state = editorReducer(state, { type: "draft/setHidden", keys: new Set(["a1"]), hidden: false });
    expect(draftById(state, "a1").hidden).toBe(false);
    expect(draftById(state, "a2").hidden).toBe(true);
  });

  test("removing a unit also unlinks it from exams covering it", () => {
    const exam: AssignmentDto = {
      ...first,
      id: "e1",
      title: "Midterm",
      kind: "exam",
      unitId: "t1",
      unitIds: ["t1", "t2"],
    };
    let state = createEditorState({
      ...source,
      assignments: [exam, ...source.assignments],
      units: [unit, { id: "t2", title: "Other", position: 1 }],
    });
    state = editorReducer(state, { type: "unit/remove", key: "t1" });
    const draft = draftById(state, "e1");
    expect(draft.unitKey).toBeNull();
    expect(draft.unitIds).toEqual(["t2"]);
  });

  test("moving a draft swaps positions with its group neighbor", () => {
    const later: AssignmentDto = { ...first, id: "a3", title: "Later", position: 1 };
    let state = createEditorState({
      ...source,
      assignments: [first, later],
    });

    state = editorReducer(state, { type: "draft/move", key: "a3", direction: "up" });

    expect(draftById(state, "a3").position).toBe(0);
    expect(draftById(state, "a1").position).toBe(1);
    expect(state.drafts.map((draft) => draft.id)).toEqual(["a3", "a1"]);
    expect(planSave(state.drafts, [first, later]).update.map((draft) => draft.id)).toEqual(["a3", "a1"]);
  });

  test("duplicate positions in another group do not mark everyone edited", () => {
    const other: AssignmentDto = { ...first, id: "a4", title: "Elsewhere", position: 1, unitId: null };
    const later: AssignmentDto = { ...first, id: "a3", title: "Later", position: 1 };
    let state = createEditorState({ ...source, assignments: [first, later, other] });

    state = editorReducer(state, { type: "draft/move", key: "a3", direction: "up" });

    expect(planSave(state.drafts, [first, later, other]).update.map((draft) => draft.id)).toEqual([
      "a3",
      "a1",
    ]);
    expect(draftById(state, "a4").position).toBe(1);
  });

  test("moving at the edge of a group is a no-op", () => {
    const state = createEditorState({ ...source, assignments: [first] });
    const moved = editorReducer(state, { type: "draft/move", key: "a1", direction: "up" });
    expect(moved).toBe(state);
  });

  test("new drafts append after the current last position", () => {
    const state = editorReducer(
      createEditorState({ ...source, assignments: [first, { ...first, id: "a3", position: 5 }] }),
      { type: "draft/add", kind: "homework", unitKey: null },
    );
    expect(state.drafts.at(-1)?.position).toBe(6);
  });

  test("reordering units renumbers their positions", () => {
    let state = createEditorState({
      ...source,
      units: [
        { id: "t1", title: "First", position: 0 },
        { id: "t2", title: "Second", position: 1 },
        { id: "t3", title: "Third", position: 2 },
      ],
    });
    state = editorReducer(state, { type: "unit/move", key: "t3", toIndex: 0 });
    expect(state.unitDrafts.map((item) => [item.key, item.position])).toEqual([
      ["t3", 0],
      ["t1", 1],
      ["t2", 2],
    ]);
  });

  test("marking a draft saved gives update plans a concrete id", () => {
    let state = editorReducer(createEditorState({ ...source, assignments: [] }), {
      type: "draft/add",
      kind: "homework",
      unitKey: null,
    });
    const added = state.drafts[0];
    if (!added) throw new Error("draft not added");
    state = editorReducer(state, {
      type: "draft/update",
      key: added.key,
      draft: { ...added, title: "New" },
    });
    state = editorReducer(state, { type: "draft/markSaved", key: added.key, id: "server-id" });

    const saved = draftById(state, "server-id");
    expect(saved.id).toBe("server-id");
    expect(planSave(state.drafts, [{ ...first, id: "server-id", title: "New", unitId: null }]).update).toEqual([]);
  });

});
