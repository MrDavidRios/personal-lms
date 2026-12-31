// Selection helpers for the course editor's bulk mode.

// Clicking a checkbox only changes that card. Shift+clicking selects every card
// between the anchor (the last card clicked without Shift) and this one, in the
// order the groups render. The clicked state is applied to the whole run, so
// Shift also works as a range deselect.
export function applySelection(
  current: ReadonlySet<string>,
  order: readonly string[],
  key: string,
  select: boolean,
  anchor: string | null,
  range: boolean,
): ReadonlySet<string> {
  const next = new Set(current);
  const from = range && anchor !== null ? order.indexOf(anchor) : -1;
  const to = order.indexOf(key);

  if (from === -1 || to === -1) {
    if (select) next.add(key);
    else next.delete(key);
    return next;
  }

  const start = Math.min(from, to);
  const end = Math.max(from, to);
  for (let index = start; index <= end; index += 1) {
    const item = order[index];
    if (item === undefined) continue;
    if (select) next.add(item);
    else next.delete(item);
  }
  return next;
}

export type SelectionState =
  | { mode: "idle" }
  | { mode: "selecting"; selected: ReadonlySet<string>; anchor: string | null };

export const IDLE_SELECTION: SelectionState = { mode: "idle" };

export type SelectionAction =
  | { type: "select"; order: readonly string[]; key: string; select: boolean; range: boolean }
  | { type: "selectGroup"; keys: readonly string[] }
  | { type: "toggleGroup"; keys: readonly string[]; select: boolean }
  | { type: "selectAll"; order: readonly string[] }
  | { type: "clear" }
  | { type: "prune"; validKeys: ReadonlySet<string> };

function assertNever(action: never): never {
  throw new Error(`Unhandled selection action: ${JSON.stringify(action)}`);
}

export function selectionReducer(state: SelectionState, action: SelectionAction): SelectionState {
  switch (action.type) {
    case "select": {
      const current = state.mode === "selecting" ? state.selected : new Set<string>();
      const anchor = state.mode === "selecting" ? state.anchor : null;
      const selected = applySelection(current, action.order, action.key, action.select, anchor, action.range);
      const keepAnchor = action.range && anchor !== null && action.order.includes(anchor);
      return { mode: "selecting", selected, anchor: keepAnchor ? anchor : action.key };
    }
    case "selectGroup": {
      const current = state.mode === "selecting" ? state.selected : new Set<string>();
      return {
        mode: "selecting",
        selected: new Set([...current, ...action.keys]),
        anchor: state.mode === "selecting" ? state.anchor : null,
      };
    }
    case "toggleGroup": {
      const current = state.mode === "selecting" ? state.selected : new Set<string>();
      const next = new Set(current);
      for (const key of action.keys) {
        if (action.select) next.add(key);
        else next.delete(key);
      }
      return {
        mode: "selecting",
        selected: next,
        anchor: state.mode === "selecting" ? state.anchor : null,
      };
    }
    case "selectAll": {
      const current = state.mode === "selecting" ? state.selected : new Set<string>();
      return {
        mode: "selecting",
        selected: new Set([...current, ...action.order]),
        anchor: state.mode === "selecting" ? state.anchor : null,
      };
    }
    case "clear":
      return IDLE_SELECTION;
    case "prune": {
      if (state.mode === "idle") return state;
      const selected = new Set([...state.selected].filter((key) => action.validKeys.has(key)));
      const anchor = state.anchor !== null && action.validKeys.has(state.anchor) ? state.anchor : null;
      return { mode: "selecting", selected, anchor };
    }
    default:
      return assertNever(action);
  }
}

export function selectedKeys(state: SelectionState, validKeys: ReadonlySet<string>): ReadonlySet<string> {
  if (state.mode === "idle") return new Set();
  return new Set([...state.selected].filter((key) => validKeys.has(key)));
}
