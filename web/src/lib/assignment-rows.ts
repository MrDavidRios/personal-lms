import { unitLabel } from "@/lib/units";
import type { Draft, UnitDraft } from "@/lib/drafts";

export type AssignmentRow =
  | {
      type: "header";
      key: string;
      groupKey: string;
      title: string | null;
      draftKeys: string[];
    }
  | { type: "card"; key: string; draft: Draft; firstInGroup: boolean; lastInGroup: boolean };

// Flatten the unit groups (plus the uncategorized tail) into a single row list
// so the virtualizer can window over it. Order matches the selection order the
// editor uses for Shift-click ranges.
export function buildRows(drafts: Draft[], unitDrafts: UnitDraft[]): AssignmentRow[] {
  const known = new Set(unitDrafts.map((unit) => unit.key));
  const groups: { id: string; groupKey: string; title: string | null; groupDrafts: Draft[] }[] = [];
  unitDrafts.forEach((unit, index) => {
    const groupDrafts = drafts.filter((draft) => draft.unitKey === unit.key);
    if (groupDrafts.length === 0) return;
    groups.push({
      id: `unit-${unit.key}`,
      groupKey: unit.key,
      title: unitLabel(index, unit.title),
      groupDrafts,
    });
  });
  const uncategorized = drafts.filter((draft) => !draft.unitKey || !known.has(draft.unitKey));
  if (uncategorized.length > 0) {
    groups.push({
      id: "uncategorized",
      groupKey: "uncategorized",
      title: unitDrafts.length > 0 ? "Uncategorized" : null,
      groupDrafts: uncategorized,
    });
  }

  const rows: AssignmentRow[] = [];
  for (const group of groups) {
    rows.push({
      type: "header",
      key: `header-${group.id}`,
      groupKey: group.groupKey,
      title: group.title,
      draftKeys: group.groupDrafts.map((draft) => draft.key),
    });
    group.groupDrafts.forEach((draft, index) => {
      rows.push({
        type: "card",
        key: draft.key,
        draft,
        firstInGroup: index === 0,
        lastInGroup: index === group.groupDrafts.length - 1,
      });
    });
  }
  return rows;
}
