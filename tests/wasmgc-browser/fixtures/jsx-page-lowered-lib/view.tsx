/** @jsxImportSource pagejsx */
/** @jsxRuntime automatic */
// The JSX half of fixture jsx-page-lowered: a view in JSX against a page runtime, as React is in a browser build.
import { render } from "pagejsx/jsx-runtime";

export interface Item { id: number; label: string; done: boolean }

// A component that calls the callback its caller passes: the callback's parameters take their types from these props.
function Picker(props: { values: readonly number[]; onPick: (value: number, index: number) => string }): unknown {
  return <ul>{props.values.map((v, i) => <li key={v}>{props.onPick(v, i)}</li>)}</ul>;
}

// A generic component: its type argument is inferred from the attributes, or written on the tag.
function Choice<T>(props: { options: readonly T[]; picked: T; label: (option: T) => string }): unknown {
  return <span>{props.options.map((o) => (o === props.picked ? "*" : "") + props.label(o)).join(",")}</span>;
}

function view(items: readonly Item[], title: string, extra: { title?: string }): unknown {
  return <section class="list" data-id="items" {...extra} hidden={items.length === 0}>
    <h2>{title} &amp; more</h2>
    {/* a comment child vanishes */}
    <Picker values={[1, 2, 3]} onPick={(value, index) => `${value * 10 + index}`} />
    <>
      {items.map((it) => <span key={it.id} class={it.done ? "done" : "open"}>{it.label}</span>)}
    </>
    <p>
      two
      lines   joined
    </p>
    <button icon={<b>x</b>} onClick={(event) => event.detail + 1} disabled />
    <Choice options={[3, 4]} picked={4} label={(n) => `#${n + 1}`} />
    <Choice<string> options={["a", "b"]} picked="a" label={(s) => s.toUpperCase()} />
  </section>;
}

export function show(items: readonly Item[], title: string, extra: { title?: string }): string {
  return render(view(items, title, extra));
}
