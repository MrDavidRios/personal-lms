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
  resources: [],
  kind: "homework",
  startDate: null,
  dueDate: null,
  remindAtStart: false,
  remindBefore: [],
  hidden: false,
  topicId: "t1",
  topicIds: [],
  lectureIds: [],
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
  test("reset replaces details, drafts, and topics from a server refresh", () => {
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
        topics: [],
      },
    });

    expect(state.title).toBe("Server title");
    expect(draftById(state, first.id).title).toBe("Server first");
    expect(draftById(state, second.id).title).toBe("Server second");
    expect(state.topicDrafts).toEqual([]);
  });

  test("reset keeps the saving flag while a save refreshes", () => {
    let state = editorReducer(createEditorState(source), { type: "saving/set", saving: true });
    state = editorReducer(state, { type: "reset", source });

    expect(state.saving).toBe(true);
  });

  test("removing a topic clears it from every draft in one action", () => {
    const state = editorReducer(createEditorState(source), { type: "topic/remove", key: topic.id });

    expect(state.topicDrafts).toEqual([]);
    expect(draftById(state, first.id).topicKey).toBeNull();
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

  test("removing a topic also unlinks it from exams covering it", () => {
    const exam: AssignmentDto = {
      ...first,
      id: "e1",
      title: "Midterm",
      kind: "exam",
      topicId: "t1",
      topicIds: ["t1", "t2"],
    };
    let state = createEditorState({
      ...source,
      assignments: [exam, ...source.assignments],
      topics: [topic, { id: "t2", title: "Other", position: 1 }],
    });
    state = editorReducer(state, { type: "topic/remove", key: "t1" });
    const draft = draftById(state, "e1");
    expect(draft.topicKey).toBeNull();
    expect(draft.topicIds).toEqual(["t2"]);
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

});
