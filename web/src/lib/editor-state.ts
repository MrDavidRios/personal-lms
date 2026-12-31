import {
  applyUnit,
  newDraft,
  newUnitDraft,
  removeDrafts,
  toDraft,
  toUnitDraft,
  type Draft,
  type SavedDraft,
  type UnitDraft,
} from "@/lib/drafts";
import type { AssignmentDto, AssignmentKind, CourseDto, UnitDto } from "@shared/model";

export type EditorSource = {
  course: CourseDto;
  assignments: AssignmentDto[];
  units: UnitDto[];
};

export type EditorState = {
  title: string;
  description: string;
  thumbnailUrl: string;
  drafts: Draft[];
  unitDrafts: UnitDraft[];
  saving: boolean;
};

export type EditorAction =
  | { type: "details/title"; value: string }
  | { type: "details/description"; value: string }
  | { type: "details/thumbnailUrl"; value: string }
  | { type: "draft/add"; kind: AssignmentKind; unitKey: string | null }
  | { type: "draft/addReadingTo"; parentKey: string }
  | { type: "draft/linkReading"; parentKey: string; readingKey: string }
  | { type: "draft/unlinkReading"; parentKey: string; readingKey: string }
  | { type: "draft/update"; key: string; draft: Draft }
  | { type: "draft/remove"; key: string }
  | { type: "draft/removeMany"; keys: ReadonlySet<string> }
  | { type: "draft/moveToUnit"; keys: ReadonlySet<string>; unitKey: string | null }
  | { type: "draft/move"; key: string; direction: "up" | "down" }
  | { type: "draft/setHidden"; keys: ReadonlySet<string>; hidden: boolean }
  | { type: "draft/replace"; drafts: Draft[] }
  | { type: "draft/markSaved"; key: string; id: string }
  | { type: "unit/add" }
  | { type: "unit/update"; key: string; patch: Partial<Pick<UnitDraft, "title" | "position">> }
  | { type: "unit/remove"; key: string }
  | { type: "unit/move"; key: string; toIndex: number }
  | { type: "unit/markSaved"; key: string; id: string }
  | { type: "saving/set"; saving: boolean }
  | { type: "reset"; source: EditorSource };

function stateFromSource(source: EditorSource): EditorState {
  return {
    title: source.course.title,
    description: source.course.description ?? "",
    thumbnailUrl: source.course.thumbnailUrl ?? "",
    drafts: source.assignments.map(toDraft),
    unitDrafts: source.units.map(toUnitDraft),
    saving: false,
  };
}

export function createEditorState(source: EditorSource): EditorState {
  return stateFromSource(source);
}

function markDraftSaved(drafts: Draft[], key: string, id: string): Draft[] {
  return drafts.map((draft) => (draft.key === key ? ({ ...draft, id } satisfies SavedDraft) : draft));
}

function markUnitSaved(unitDrafts: UnitDraft[], key: string, id: string): UnitDraft[] {
  return unitDrafts.map((unit) => (unit.key === key ? { ...unit, id } : unit));
}

function nextDraftPosition(drafts: Draft[]): number {
  return drafts.reduce((max, draft) => Math.max(max, draft.position), -1) + 1;
}

function draftGroup(draft: Draft, knownUnitKeys: ReadonlySet<string>): string {
  return draft.unitKey && knownUnitKeys.has(draft.unitKey) ? draft.unitKey : "uncategorized";
}

// Moves a draft one slot within its visible group (same tab and unit). Swapping
// the two positions keeps unrelated rows untouched. If the two neighbors share
// a position (legacy data), only that group is renumbered so the swap works.
function moveDraft(
  drafts: Draft[],
  key: string,
  direction: "up" | "down",
  unitDrafts: UnitDraft[],
): Draft[] {
  const target = drafts.find((draft) => draft.key === key);
  if (!target) return drafts;

  const knownUnitKeys = new Set(unitDrafts.map((unit) => unit.key));
  const group = draftGroup(target, knownUnitKeys);
  const siblings = drafts.filter(
    (draft) => draft.kind === target.kind && draftGroup(draft, knownUnitKeys) === group,
  );
  const fromIndex = siblings.findIndex((draft) => draft.key === key);
  const toIndex = fromIndex + (direction === "up" ? -1 : 1);
  const neighbor = siblings[toIndex];
  if (fromIndex === -1 || !neighbor) return drafts;

  let working = drafts;
  if (target.position === neighbor.position) {
    const base = Math.min(...siblings.map((draft) => draft.position));
    const positions = new Map(siblings.map((draft, index) => [draft.key, base + index]));
    working = drafts.map((draft) => {
      const position = positions.get(draft.key);
      return position === undefined || position === draft.position ? draft : { ...draft, position };
    });
  }
  const moved = working.find((draft) => draft.key === key);
  const swapped = working.find((draft) => draft.key === neighbor.key);
  if (!moved || !swapped || moved.position === swapped.position) return drafts;

  return working
    .map((draft) => {
      if (draft.key === moved.key) return { ...draft, position: swapped.position };
      if (draft.key === swapped.key) return { ...draft, position: moved.position };
      return draft;
    })
    .sort((a, b) => a.position - b.position);
}

function withoutUnit(drafts: Draft[], unitKey: string): Draft[] {
  return drafts.map((draft) => {
    const clearPrimary = draft.unitKey === unitKey;
    const clearLinked = draft.unitIds.includes(unitKey);
    if (!clearPrimary && !clearLinked) return draft;
    return {
      ...draft,
      unitKey: clearPrimary ? null : draft.unitKey,
      unitIds: draft.unitIds.filter((id) => id !== unitKey),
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
      return {
        ...state,
        drafts: [
          ...state.drafts,
          newDraft(action.kind, action.unitKey, nextDraftPosition(state.drafts)),
        ],
      };
    case "draft/addReadingTo": {
      const reading = newDraft("reading", null, nextDraftPosition(state.drafts));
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
    case "draft/moveToUnit":
      return { ...state, drafts: applyUnit(state.drafts, action.keys, action.unitKey) };
    case "draft/move": {
      const drafts = moveDraft(state.drafts, action.key, action.direction, state.unitDrafts);
      return drafts === state.drafts ? state : { ...state, drafts };
    }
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
    case "unit/add":
      return {
        ...state,
        unitDrafts: [
          ...state.unitDrafts,
          newUnitDraft(state.unitDrafts.reduce((max, unit) => Math.max(max, unit.position), -1) + 1),
        ],
      };
    case "unit/update":
      return {
        ...state,
        unitDrafts: state.unitDrafts.map((unit) =>
          unit.key === action.key ? { ...unit, ...action.patch } : unit,
        ),
      };
    case "unit/remove":
      return {
        ...state,
        unitDrafts: state.unitDrafts.filter((unit) => unit.key !== action.key),
        drafts: withoutUnit(state.drafts, action.key),
      };
    case "unit/move": {
      const fromIndex = state.unitDrafts.findIndex((unit) => unit.key === action.key);
      const toIndex = Math.max(0, Math.min(action.toIndex, state.unitDrafts.length - 1));
      if (fromIndex === -1 || toIndex === fromIndex) return state;
      const unitDrafts = [...state.unitDrafts];
      const [moved] = unitDrafts.splice(fromIndex, 1);
      if (!moved) return state;
      unitDrafts.splice(toIndex, 0, moved);
      return {
        ...state,
        unitDrafts: unitDrafts.map((unit, index) => ({ ...unit, position: index })),
      };
    }
    case "unit/markSaved":
      return { ...state, unitDrafts: markUnitSaved(state.unitDrafts, action.key, action.id) };
    case "saving/set":
      return { ...state, saving: action.saving };
    case "reset":
      return { ...stateFromSource(action.source), saving: state.saving };
    default:
      return assertNever(action);
  }
}
