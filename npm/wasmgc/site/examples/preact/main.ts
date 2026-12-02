// The table in Preact: React's component model in a small virtual DOM, written with h(...) calls.
import { h, render } from "preact";
import { useState } from "preact/hooks";
import { buildRows, OPS, swapRows, updateEveryTenth, type Row } from "../shared/rows.ts";

function App() {
  const [rows, setRows] = useState<Row[]>([]);
  const [selected, setSelected] = useState(0);
  const actions: Record<string, () => void> = {
    create: () => setRows(buildRows(1000)),
    "create-many": () => setRows(buildRows(10000)),
    append: () => setRows((current) => current.concat(buildRows(1000))),
    update: () => setRows((current) => updateEveryTenth(current)),
    swap: () => setRows((current) => swapRows(current)),
    clear: () => setRows([]),
  };
  return h("div", null,
    h("div", { class: "ops" }, OPS.map(({ op, label }) => h("button", { key: op, "data-op": op, onClick: () => actions[op]!() }, label))),
    h("table", { class: "rows" }, h("tbody", null, rows.map((row) =>
      h("tr", { key: row.id, class: row.id === selected ? "selected" : "" },
        h("td", { class: "id" }, row.id),
        h("td", null, h("a", { onClick: () => setSelected(row.id) }, row.label)),
        h("td", null, h("button", { class: "remove", "aria-label": "Remove row", onClick: () => setRows((current) => current.filter((r) => r.id !== row.id)) }, "×")))))));
}
render(h(App, null), document.getElementById("app")!);
