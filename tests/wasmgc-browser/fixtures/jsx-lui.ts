// JSX compiles: a .tsx view (jsx-lui-view.tsx) written in JSX through LUI's jsx-runtime, the same tree the JavaScript
// build makes. Nested elements, keyed rows from .map, a spread, a boolean attribute, entities, a comment child,
// multi-line text joined by React's whitespace rules and a self-closing element; the tree is printed as markup.
import type { VElement, VNode } from "../../../packages/lui/src/vdom.ts";
import { view } from "./jsx-lui-view.tsx";

function markup(n: VNode): string {
  if (n.kind === "text") return JSON.stringify(n.text);
  const a = n.attrs, parts: string[] = [];
  if (a.class !== undefined) parts.push(`class=${a.class}`);
  if (a.title !== undefined) parts.push(`title=${a.title}`);
  if (a["data-id"] !== undefined) parts.push(`data-id=${a["data-id"]}`);
  if (a.type !== undefined) parts.push(`type=${a.type}`);
  if (a.hidden !== undefined) parts.push(`hidden=${a.hidden}`);
  if (a.checked !== undefined) parts.push(`checked=${a.checked}`);
  if (a.disabled !== undefined) parts.push(`disabled=${a.disabled}`);
  const key = n.key !== null ? ` key=${n.key}` : Number.isNaN(n.numKey) ? "" : ` key=${n.numKey}`;
  return `<${n.tag}${parts.length ? " " + parts.join(" ") : ""}${key}>${n.children.map(markup).join("")}</${n.tag}>`;
}

const rows = [{ id: 1, label: "first", done: false }, { id: 2, label: "second", done: true }];
const tree: VElement = view(rows, "Rows", { title: "spread" });
console.log(markup(tree));
console.log(markup(view([], "Empty", {})));
