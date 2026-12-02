/** @jsxImportSource @scriptw/lui */
// The table in LUI, scriptw's own UI library: a model, a message type, a pure update and a view in JSX.
import { only, program, type Next, type VElement } from "@scriptw/lui";
import { buildRows, OPS, swapRows, updateEveryTenth, type Row } from "../shared/rows.ts";

type Model = { rows: Row[]; selected: number };
type Msg =
  | { kind: "op"; op: string }
  | { kind: "select"; id: number }
  | { kind: "remove"; id: number };

function apply(op: string, rows: Row[]): Row[] {
  switch (op) {
    case "create": return buildRows(1000);
    case "create-many": return buildRows(10000);
    case "append": return rows.concat(buildRows(1000));
    case "update": return updateEveryTenth(rows);
    case "swap": return swapRows(rows);
    default: return [];
  }
}

const update = (msg: Msg, m: Model): Next<Model, Msg> => {
  switch (msg.kind) {
    case "op": return only({ rows: apply(msg.op, m.rows), selected: m.selected });
    case "select": return only({ rows: m.rows, selected: msg.id });
    case "remove": return only({ rows: m.rows.filter((row) => row.id !== msg.id), selected: m.selected });
  }
};

const rowView = (row: Row, selected: number, send: (msg: Msg) => void): VElement =>
  <tr key={row.id} class={row.id === selected ? "selected" : ""}>
    <td class="id">{String(row.id)}</td>
    <td><a onClick={() => send({ kind: "select", id: row.id })}>{row.label}</a></td>
    <td><button class="remove" aria-label="Remove row" onClick={() => send({ kind: "remove", id: row.id })}>×</button></td>
  </tr>;

const view = (m: Model, send: (msg: Msg) => void): VElement =>
  <div>
    <div class="ops">
      {/* LUI's attribute set is closed, to compile well: the toolbar names its operations by data-id. */}
      {OPS.map(({ op, label }) => <button key={op} data-id={op} onClick={() => send({ kind: "op", op })}>{label}</button>)}
    </div>
    <table class="rows"><tbody>{m.rows.map((row) => rowView(row, m.selected, send))}</tbody></table>
  </div>;

program<Model, Msg>({ init: only({ rows: [], selected: 0 }), update, view, name: "rows" }, document.getElementById("app")!);
