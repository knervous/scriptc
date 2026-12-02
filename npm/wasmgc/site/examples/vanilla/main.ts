// The table in plain DOM calls: no framework, the browser's own API from TypeScript.
import { buildRows, OPS, swapRows, updateEveryTenth, type Row } from "../shared/rows.ts";

const root = document.getElementById("app")!;
const toolbar = document.createElement("div");
toolbar.className = "ops";
const table = document.createElement("table");
table.className = "rows";
const body = document.createElement("tbody");
table.appendChild(body);
root.append(toolbar, table);

let rows: Row[] = [];
let selected = 0;
const elements = new Map<number, HTMLTableRowElement>();

function rowElement(row: Row): HTMLTableRowElement {
  const tr = document.createElement("tr");
  const id = document.createElement("td");
  id.className = "id";
  id.textContent = String(row.id);
  const label = document.createElement("td");
  const link = document.createElement("a");
  link.textContent = row.label;
  link.addEventListener("click", () => select(row.id));
  label.appendChild(link);
  const remove = document.createElement("td");
  const x = document.createElement("button");
  x.className = "remove";
  x.setAttribute("aria-label", "Remove row");
  x.textContent = "×";
  x.addEventListener("click", () => removeRow(row.id));
  remove.appendChild(x);
  tr.append(id, label, remove);
  return tr;
}

/** Brings the table in line with `next`: reuses each row's element by id, updates changed labels, keeps order. */
function render(next: Row[]): void {
  const keep = new Set<number>();
  for (const row of next) keep.add(row.id);
  for (const [id, tr] of elements) if (!keep.has(id)) { tr.remove(); elements.delete(id); }
  let cursor: ChildNode | null = body.firstChild;
  for (const row of next) {
    let tr = elements.get(row.id);
    if (!tr) {
      tr = rowElement(row);
      elements.set(row.id, tr);
    } else {
      const link = tr.children[1]!.firstChild as HTMLAnchorElement;
      if (link.textContent !== row.label) link.textContent = row.label;
    }
    if (tr !== cursor) body.insertBefore(tr, cursor);
    else cursor = cursor.nextSibling;
  }
  rows = next;
}

function select(id: number): void {
  elements.get(selected)?.classList.remove("selected");
  selected = id;
  elements.get(id)?.classList.add("selected");
}

function removeRow(id: number): void {
  render(rows.filter((row) => row.id !== id));
}

const actions: Record<string, () => void> = {
  create: () => render(buildRows(1000)),
  "create-many": () => render(buildRows(10000)),
  append: () => render(rows.concat(buildRows(1000))),
  update: () => render(updateEveryTenth(rows)),
  swap: () => render(swapRows(rows)),
  clear: () => { body.textContent = ""; elements.clear(); rows = []; },
};
for (const { op, label } of OPS) {
  const button = document.createElement("button");
  button.dataset["op"] = op;
  button.textContent = label;
  button.addEventListener("click", () => actions[op]!());
  toolbar.appendChild(button);
}
