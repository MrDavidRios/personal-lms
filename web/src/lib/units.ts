// Unit numbers are positional, not part of the editable name. Keep this
// formatting in one place so every view agrees on the implicit "Unit N" label.
export function unitLabel(index: number, title: string): string {
  const name = title.trim();
  return name ? `Unit ${index + 1}: ${name}` : `Unit ${index + 1}`;
}
