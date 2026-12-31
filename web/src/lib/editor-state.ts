import {
  applyTopic,
  newDraft,
  newTopicDraft,
  removeDrafts,
  toDraft,
  toTopicDraft,
  type Draft,
  type SavedDraft,
  type TopicDraft,
} from "@/lib/drafts";
import type { AssignmentDto, AssignmentKind, CourseDto, TopicDto } from "@shared/model";

export type EditorSource = {
  course: CourseDto;
  assignments: AssignmentDto[];
  topics: TopicDto[];
};

export type EditorState = {
  title: string;
  description: string;
  thumbnailUrl: string;
  drafts: Draft[];
  topicDrafts: TopicDraft[];
  saving: boolean;
};

export type EditorAction =
  | { type: "details/title"; value: string }
  | { type: "details/description"; value: string }
  | { type: "details/thumbnailUrl"; value: string }
  | { type: "draft/add"; kind: AssignmentKind; topicKey: string | null }
  | { type: "draft/addReadingTo"; parentKey: string }
  | { type: "draft/linkReading"; parentKey: string; readingKey: string }
  | { type: "draft/unlinkReading"; parentKey: string; readingKey: string }
  | { type: "draft/update"; key: string; draft: Draft }
  | { type: "draft/remove"; key: string }
  | { type: "draft/removeMany"; keys: ReadonlySet<string> }
  | { type: "draft/moveToTopic"; keys: ReadonlySet<string>; topicKey: string | null }
  | { type: "draft/setHidden"; keys: ReadonlySet<string>; hidden: boolean }
  | { type: "draft/replace"; drafts: Draft[] }
  | { type: "draft/markSaved"; key: string; id: string }
  | { type: "topic/add" }
  | { type: "topic/update"; key: string; patch: Partial<Pick<TopicDraft, "title" | "position">> }
  | { type: "topic/remove"; key: string }
  | { type: "topic/markSaved"; key: string; id: string }
  | { type: "saving/set"; saving: boolean }
  | { type: "reset"; source: EditorSource };

function stateFromSource(source: EditorSource): EditorState {
  return {
    title: source.course.title,
    description: source.course.description ?? "",
    thumbnailUrl: source.course.thumbnailUrl ?? "",
    drafts: source.assignments.map(toDraft),
    topicDrafts: source.topics.map(toTopicDraft),
    saving: false,
  };
}

export function createEditorState(source: EditorSource): EditorState {
  return stateFromSource(source);
}

function markDraftSaved(drafts: Draft[], key: string, id: string): Draft[] {
  return drafts.map((draft) => (draft.key === key ? ({ ...draft, id } satisfies SavedDraft) : draft));
}

function markTopicSaved(topicDrafts: TopicDraft[], key: string, id: string): TopicDraft[] {
  return topicDrafts.map((topic) => (topic.key === key ? { ...topic, id } : topic));
}

function withoutTopic(drafts: Draft[], topicKey: string): Draft[] {
  return drafts.map((draft) => {
    const clearPrimary = draft.topicKey === topicKey;
    const clearLinked = draft.topicIds.includes(topicKey);
    if (!clearPrimary && !clearLinked) return draft;
    return {
      ...draft,
      topicKey: clearPrimary ? null : draft.topicKey,
      topicIds: draft.topicIds.filter((id) => id !== topicKey),
    };
  });
}

function assertNever(action: never): never {
  throw new Error(`Unhandled editor action: ${JSON.stringify(action)}`);
}

export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case "details/title":
      return { ...state, title: action.value };
    case "details/description":
      return { ...state, description: action.value };
    case "details/thumbnailUrl":
      return { ...state, thumbnailUrl: action.value };
    case "draft/add":
      return { ...state, drafts: [...state.drafts, newDraft(action.kind, action.topicKey)] };
    case "draft/addReadingTo": {
      const reading = newDraft("reading");
      const drafts = state.drafts.map((draft) =>
        draft.key === action.parentKey
          ? { ...draft, readingIds: [...new Set([...draft.readingIds, reading.key])] }
          : draft,
      );
      return { ...state, drafts: [...drafts, reading] };
    }
    case "draft/linkReading":
      return {
        ...state,
        drafts: state.drafts.map((draft) =>
          draft.key === action.parentKey && !draft.readingIds.includes(action.readingKey)
            ? { ...draft, readingIds: [...draft.readingIds, action.readingKey] }
            : draft,
        ),
      };
    case "draft/unlinkReading":
      return {
        ...state,
        drafts: state.drafts.map((draft) =>
          draft.key === action.parentKey
            ? { ...draft, readingIds: draft.readingIds.filter((ref) => ref !== action.readingKey) }
            : draft,
        ),
      };
    case "draft/update":
      return {
        ...state,
        drafts: state.drafts.map((draft) => (draft.key === action.key ? action.draft : draft)),
      };
    case "draft/remove":
      return { ...state, drafts: removeDrafts(state.drafts, new Set([action.key])) };
    case "draft/removeMany":
      return { ...state, drafts: removeDrafts(state.drafts, action.keys) };
    case "draft/moveToTopic":
      return { ...state, drafts: applyTopic(state.drafts, action.keys, action.topicKey) };
    case "draft/setHidden":
      return {
        ...state,
        drafts: state.drafts.map((draft) =>
          action.keys.has(draft.key) && draft.kind !== "reading"
            ? { ...draft, hidden: action.hidden }
            : draft,
        ),
      };
    case "draft/replace":
      return { ...state, drafts: action.drafts };
    case "draft/markSaved":
      return { ...state, drafts: markDraftSaved(state.drafts, action.key, action.id) };
    case "topic/add":
      return {
        ...state,
        topicDrafts: [
          ...state.topicDrafts,
          newTopicDraft(state.topicDrafts.reduce((max, topic) => Math.max(max, topic.position), -1) + 1),
        ],
      };
    case "topic/update":
      return {
        ...state,
        topicDrafts: state.topicDrafts.map((topic) =>
          topic.key === action.key ? { ...topic, ...action.patch } : topic,
        ),
      };
    case "topic/remove":
      return {
        ...state,
        topicDrafts: state.topicDrafts.filter((topic) => topic.key !== action.key),
        drafts: withoutTopic(state.drafts, action.key),
      };
    case "topic/markSaved":
      return { ...state, topicDrafts: markTopicSaved(state.topicDrafts, action.key, action.id) };
    case "saving/set":
      return { ...state, saving: action.saving };
    case "reset":
      return { ...stateFromSource(action.source), saving: state.saving };
    default:
      return assertNever(action);
  }
}
