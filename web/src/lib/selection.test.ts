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
