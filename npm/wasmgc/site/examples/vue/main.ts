// The table in Vue 3: reactive state and a render function of h(...) calls (no template compiler at run time).
import { createApp, h, shallowRef } from "vue";
import { buildRows, OPS, swapRows, updateEveryTenth, type Row } from "../shared/rows.ts";

createApp({
  setup() {
    const rows = shallowRef<Row[]>([]);
    const selected = shallowRef(0);
    const actions: Record<string, () => void> = {
      create: () => { rows.value = buildRows(1000); },
      "create-many": () => { rows.value = buildRows(10000); },
      append: () => { rows.value = rows.value.concat(buildRows(1000)); },
      update: () => { rows.value = updateEveryTenth(rows.value); },
      swap: () => { rows.value = swapRows(rows.value); },
      clear: () => { rows.value = []; },
    };
    return () => h("div", [
      h("div", { class: "ops" }, OPS.map(({ op, label }) => h("button", { key: op, "data-op": op, onClick: () => actions[op]!() }, label))),
      h("table", { class: "rows" }, [h("tbody", rows.value.map((row) =>
        h("tr", { key: row.id, class: row.id === selected.value ? "selected" : "" }, [
          h("td", { class: "id" }, String(row.id)),
          h("td", [h("a", { onClick: () => { selected.value = row.id; } }, row.label)]),
          h("td", [h("button", { class: "remove", "aria-label": "Remove row", onClick: () => { rows.value = rows.value.filter((r) => r.id !== row.id); } }, "×")]),
        ])))]),
    ]);
  },
}).mount("#app");
