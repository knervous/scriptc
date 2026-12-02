/** @jsxImportSource ../../../packages/lui/src */
/** @jsxRuntime automatic */
// The JSX half of fixture jsx-lui: a view in TSX through LUI's own runtime (the compiler rewrites each element into a
// call of its jsx-runtime before the checker reads the file).
import type { VElement } from "../../../packages/lui/src/vdom.ts";

export interface Row { id: number; label: string; done: boolean }

const badge = (n: number): VElement => <b class="badge">{n}</b>;

export function view(rows: readonly Row[], title: string, extra: { title?: string }): VElement {
  return <section class="list" data-id="rows" {...extra} hidden={rows.length === 0}>
    <h2>{title} &amp; more</h2>
    {/* a comment child vanishes */}
    <ul>
      {rows.map((r) => <li key={r.id} class={r.done ? "done" : "open"}>
        {r.label}
        {badge(r.id)}
      </li>)}
    </ul>
    <p>
      two
      lines   joined
    </p>
    <input type="checkbox" checked disabled={false} />
  </section>;
}
