// A setter made per key: `setPanel("terrain")` takes a partial of that key's own record, at top level and inside a function.
type Panels = { terrain: { brush: number; on: boolean }; review: { text: string; tags: string[] } };
type PanelKey = keyof Panels;
type Msg = { readonly kind: "text"; readonly text: string }
  | { readonly kind: "panel"; readonly panel: PanelKey; readonly patch: Partial<Panels[PanelKey]> };
const seen: string[] = [];
const send = (msg: Msg): void => { seen.push(JSON.stringify(msg)); };

const setPanel = <K extends PanelKey>(panel: K) => (patch: Partial<Panels[K]>) => send({ kind: "panel", panel, patch });
function show<K extends PanelKey>(panel: K, patch: Readonly<Panels[K]>): void { send({ kind: "panel", panel, patch }); }
setPanel("terrain")({ brush: 3 });
setPanel("review")({ text: "y" });
show("review", { text: "x", tags: ["a"] });

function page(post: (msg: Msg) => void) {
  const set = <K extends PanelKey>(panel: K) => (patch: Partial<Panels[K]>) => post({ kind: "panel", panel, patch });
  const brush = set("terrain");
  const dock = (which: string) => {
    if (which === "review") return { title: which, clear: () => set("review")({ text: "", tags: [] }) };
    return { title: which, clear: () => brush({ on: false }) };
  };
  return { brush, dock };
}
const first = page(send);
first.brush({ brush: 9, on: true });
for (const which of ["review", "terrain"]) { const d = first.dock(which); d.clear(); console.log(d.title); }
console.log(seen.join("\n"));
