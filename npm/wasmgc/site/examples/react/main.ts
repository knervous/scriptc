// The table in React 19: function components and hooks, written with createElement calls.
import { createElement as h, memo, useState } from "react";
import { createRoot } from "react-dom/client";
import { buildRows, OPS, swapRows, updateEveryTenth, type Row } from "../shared/rows.ts";

const RowView = memo(function RowView(props: { row: Row; selected: boolean; onSelect: (id: number) => void; onRemove: (id: number) => void }) {
  const { row } = props;
  return h("tr", { className: props.selected ? "selected" : "" },
    h("td", { className: "id" }, row.id),
    h("td", null, h("a", { onClick: () => props.onSelect(row.id) }, row.label)),
    h("td", null, h("button", { className: "remove", "aria-label": "Remove row", onClick: () => props.onRemove(row.id) }, "×")));
});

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
  const onRemove = (id: number) => setRows((current) => current.filter((r) => r.id !== id));
  return h("div", null,
    h("div", { className: "ops" }, OPS.map(({ op, label }) => h("button", { key: op, "data-op": op, onClick: () => actions[op]!() }, label))),
    h("table", { className: "rows" }, h("tbody", null, rows.map((row) =>
      h(RowView, { key: row.id, row, selected: row.id === selected, onSelect: setSelected, onRemove })))));
}
createRoot(document.getElementById("app")!).render(h(App));
