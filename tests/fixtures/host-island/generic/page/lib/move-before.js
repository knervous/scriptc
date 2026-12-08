// Element.moveBefore (move-before.ts): a focused input moved between two hosts keeps the focus and its value; a move
// into another tree is a HierarchyRequestError, a reference that is not a child a NotFoundError.
export function run() {
  const a = document.createElement("div");
  const b = document.createElement("div");
  const marker = document.createElement("span");
  b.appendChild(marker);
  document.body.append(a, b);
  const input = document.createElement("input");
  input.value = "kept";
  a.appendChild(input);
  input.focus();
  const lines = [`method ${typeof b.moveBefore}`];
  b.moveBefore(input, marker);
  lines.push(`moved ${input.parentNode === b} ${input.nextSibling === marker} focused ${document.activeElement === input} value ${input.value}`);
  try {
    document.createElement("div").moveBefore(input, null);
    lines.push("other tree moved");
  } catch (e) {
    lines.push(`other tree ${e.name}`);
  }
  try {
    a.moveBefore(input, marker);
    lines.push("not a child moved");
  } catch (e) {
    lines.push(`not a child ${e.name}`);
  }
  return lines;
}
