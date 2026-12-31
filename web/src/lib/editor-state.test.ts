import { describe, expect, test } from "bun:test";
import { planSave, toDraft } from "@/lib/drafts";
import { createEditorState, editorReducer, type EditorSource } from "@/lib/editor-state";
import type { AssignmentDto, CourseDto, TopicDto } from "@shared/model";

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
  link: null,
  kind: "homework",
  startDate: null,
  dueDate: null,
  remindAtStart: false,
  remindBefore: [],
  topicId: "t1",
  readingIds: [],
  state: null,
};

const second: AssignmentDto = {
  ...first,
  id: "a2",
  title: "Second",
  topicId: null,
};

const topic: TopicDto = { id: "t1", title: "Topic", position: 0 };

const source: EditorSource = {
  course,
  assignments: [first, second],
  topics: [topic],
};

function draftById(state: ReturnType<typeof createEditorState>, id: string) {
  const draft = state.drafts.find((item) => item.id === id);
  if (!draft) throw new Error(`missing draft ${id}`);
  return draft;
}

describe("editorReducer", () => {
  test("server sync lets clean details follow the server and keeps dirty ones", () => {
    let state = createEditorState(source);
    state = editorReducer(state, { type: "details/title", value: "Local title" });
    state = editorReducer(state, {
      type: "server/sync",
      source: {
        ...source,
        course: { ...course, title: "Server title", description: "Server description" },
      },
    });

    expect(state.title).toBe("Local title");
    expect(state.description).toBe("Server description");
  });

  test("server sync reconciles drafts while preserving dirty edits", () => {
    let state = createEditorState(source);
    state = editorReducer(state, {
      type: "draft/update",
      key: second.id,
      draft: { ...toDraft(second), title: "Local edit" },
    });

    const added: AssignmentDto = { ...first, id: "a3", title: "Added" };
    state = editorReducer(state, {
      type: "server/sync",
      source: {
        ...source,
        assignments: [{ ...first, title: "Server first" }, { ...second, title: "Server second" }, added],
      },
    });

    expect(draftById(state, first.id).title).toBe("Server first");
    expect(draftById(state, second.id).title).toBe("Local edit");
    expect(draftById(state, added.id).title).toBe("Added");
  });

  test("a draft removed on the server disappears from local state", () => {
    const state = editorReducer(createEditorState(source), {
      type: "server/sync",
      source: { ...source, assignments: [first] },
    });

    expect(state.drafts.map((draft) => draft.id)).toEqual([first.id]);
  });

  test("removing a topic clears it from every draft in one action", () => {
    const state = editorReducer(createEditorState(source), { type: "topic/remove", key: topic.id });

    expect(state.topicDrafts).toEqual([]);
    expect(draftById(state, first.id).topicKey).toBeNull();
  });

  test("marking a draft saved gives update plans a concrete id", () => {
    let state = editorReducer(createEditorState({ ...source, assignments: [] }), {
      type: "draft/add",
      kind: "homework",
      topicKey: null,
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
    expect(planSave(state.drafts, [{ ...first, id: "server-id", title: "New", topicId: null }]).update).toEqual([]);
  });

  test("reset restores the server snapshot and clears local edits", () => {
    let state = createEditorState(source);
    state = editorReducer(state, { type: "details/title", value: "Local title" });
    state = editorReducer(state, { type: "draft/remove", key: second.id });
    state = editorReducer(state, { type: "reset", source });

    expect(state.title).toBe(course.title);
    expect(state.drafts.map((draft) => draft.id)).toEqual([first.id, second.id]);
  });
});
