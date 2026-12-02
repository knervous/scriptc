// The table in Solid: signals and fine-grained updates, compiled from JSX by Solid's own compiler.
import { createSignal, For } from "solid-js";
import { render } from "solid-js/web";
import { buildRows, OPS, swapRows, updateEveryTenth, type Row } from "../shared/rows.ts";

function App() {
  const [rows, setRows] = createSignal<Row[]>([]);
  const [selected, setSelected] = createSignal(0);
  const actions: Record<string, () => void> = {
    create: () => setRows(buildRows(1000)),
    "create-many": () => setRows(buildRows(10000)),
    append: () => setRows(rows().concat(buildRows(1000))),
    update: () => setRows(updateEveryTenth(rows())),
    swap: () => setRows(swapRows(rows())),
    clear: () => setRows([]),
  };
  return (
    <div>
      <div class="ops">
        <For each={OPS}>{(item) => <button data-op={item.op} onClick={() => actions[item.op]!()}>{item.label}</button>}</For>
      </div>
      <table class="rows">
        <tbody>
          <For each={rows()}>{(row) => (
            <tr class={selected() === row.id ? "selected" : ""}>
              <td class="id">{row.id}</td>
              <td><a onClick={() => setSelected(row.id)}>{row.label}</a></td>
              <td><button class="remove" aria-label="Remove row" onClick={() => setRows(rows().filter((r) => r.id !== row.id))}>×</button></td>
            </tr>
          )}</For>
        </tbody>
      </table>
    </div>
  );
}
render(() => <App />, document.getElementById("app")!);
