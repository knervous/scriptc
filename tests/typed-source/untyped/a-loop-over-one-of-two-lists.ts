// A loop over one of two lists with different elements.
interface Item { checked?: boolean | "mixed"; label: string }
interface Node1<T, F> { readonly element: T; readonly filter: F | undefined; readonly children: Node1<T, F>[] }
interface Element1<T> { readonly element: T; readonly children?: Iterable<Element1<T>> }
interface Filter { readonly marks?: number[] }
function parentState(children: Node1<Item | null, Filter>[] | Element1<Item>[]): boolean | "mixed" {
  let checks = false, unchecks = false, mixed = false;
  for (const element of children) { switch (element.element?.checked) { case "mixed": mixed = true; break; case true: checks = true; break; default: unchecks = true; break; } if (checks && unchecks && mixed) break; }
  return unchecks ? mixed ? "mixed" : checks ? "mixed" : false : mixed ? "mixed" : checks;
}
const el = (checked?: boolean | "mixed"): Element1<Item> => ({ element: { checked, label: "l" } });
const nd = (checked?: boolean | "mixed"): Node1<Item | null, Filter> => ({ element: { checked, label: "n" }, filter: undefined, children: [] });
console.log(parentState([el(true), el(true)]), parentState([el(true), el(false)]), parentState([nd("mixed")]), parentState([nd(false)]), parentState([{ element: null, filter: {}, children: [] }, nd(true)]), parentState([]));
export {};
