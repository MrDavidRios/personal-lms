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
