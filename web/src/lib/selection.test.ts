import { describe, expect, test } from "bun:test";
import { applySelection } from "@/lib/selection";

const ORDER = ["a", "b", "c", "d"];

describe("applySelection", () => {
  test("a plain click toggles one card", () => {
    const selected = applySelection(new Set(["b"]), ORDER, "c", true, "a", false);
    expect([...selected].sort()).toEqual(["b", "c"]);

    const cleared = applySelection(selected, ORDER, "b", false, "a", false);
    expect([...cleared].sort()).toEqual(["c"]);
  });

  test("Shift extends forward from the anchor, inclusive", () => {
    const selected = applySelection(new Set(["a"]), ORDER, "c", true, "a", true);
    expect([...selected].sort()).toEqual(["a", "b", "c"]);
  });

  test("Shift extends backward from the anchor", () => {
    const selected = applySelection(new Set(["d"]), ORDER, "b", true, "d", true);
    expect([...selected].sort()).toEqual(["b", "c", "d"]);
  });

  test("Shift applies the clicked state to the whole run", () => {
    const selected = applySelection(new Set(ORDER), ORDER, "b", false, "d", true);
    expect([...selected].sort()).toEqual(["a"]);
  });

  test("Shift without an anchor behaves like a plain click", () => {
    const selected = applySelection(new Set(), ORDER, "c", true, null, true);
    expect([...selected]).toEqual(["c"]);
  });

  test("Shift with an anchor outside the order behaves like a plain click", () => {
    const selected = applySelection(new Set(["a"]), ORDER, "c", true, "gone", true);
    expect([...selected].sort()).toEqual(["a", "c"]);
  });
});

import {
  IDLE_SELECTION,
  selectedKeys,
  selectionReducer,
  type SelectionState,
} from "@/lib/selection";

describe("selectionReducer", () => {
  test("a plain click starts selecting and sets the anchor", () => {
    const state = selectionReducer(IDLE_SELECTION, {
      type: "select",
      order: ORDER,
      key: "b",
      select: true,
      range: false,
    });

    expect(state.mode).toBe("selecting");
    if (state.mode !== "selecting") throw new Error("expected selecting");
    expect([...state.selected]).toEqual(["b"]);
    expect(state.anchor).toBe("b");
  });

  test("Shift extends from the anchor and keeps it", () => {
    const state: SelectionState = selectionReducer(
      selectionReducer(IDLE_SELECTION, {
        type: "select",
        order: ORDER,
        key: "a",
        select: true,
        range: false,
      }),
      { type: "select", order: ORDER, key: "c", select: true, range: true },
    );

    if (state.mode !== "selecting") throw new Error("expected selecting");
    expect([...state.selected].sort()).toEqual(["a", "b", "c"]);
    expect(state.anchor).toBe("a");
  });

  test("group selection, select all, and clear update one state object", () => {
    let state = selectionReducer(IDLE_SELECTION, { type: "selectGroup", keys: ["a", "b"] });
    state = selectionReducer(state, { type: "toggleGroup", keys: ["b", "c"], select: true });
    if (state.mode !== "selecting") throw new Error("expected selecting");
    expect([...state.selected].sort()).toEqual(["a", "b", "c"]);

    state = selectionReducer(state, { type: "selectAll", order: ORDER });
    if (state.mode !== "selecting") throw new Error("expected selecting");
    expect([...state.selected].sort()).toEqual(ORDER);

    expect(selectionReducer(state, { type: "clear" })).toEqual(IDLE_SELECTION);
  });

  test("derived selection and pruning ignore keys that are gone", () => {
    let state = selectionReducer(IDLE_SELECTION, { type: "selectAll", order: ["a", "b", "c"] });
    if (state.mode !== "selecting") throw new Error("expected selecting");
    state = selectionReducer(state, { type: "prune", validKeys: new Set(["b", "c"]) });

    if (state.mode !== "selecting") throw new Error("expected selecting");
    expect([...state.selected].sort()).toEqual(["b", "c"]);
    expect([...selectedKeys(state, new Set(["c"]))]).toEqual(["c"]);
  });
});
