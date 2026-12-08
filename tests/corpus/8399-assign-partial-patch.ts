// Object.assign of a Partial<Row> patch onto its row: the fields the patch has are written, the row itself comes back.
interface Emitter {
  id: string;
  volume: number;
  tags: string[];
  mode: "loop" | "once";
  label: string | null;
  fade?: number;
  at: { x: number; y: number };
}
const emitters: Emitter[] = [
  { id: "a", volume: 1, tags: ["wind"], mode: "loop", label: null, at: { x: 0, y: 0 } },
  { id: "b", volume: 2, tags: [], mode: "once", label: "b", fade: 3, at: { x: 1, y: 1 } },
];
function patch(id: string, values: Partial<Emitter>): Emitter | undefined {
  const emitter = emitters.find((item) => item.id === id);
  if (emitter) {
    const same = Object.assign(emitter, values);
    console.log(same === emitter);
  }
  return emitter;
}
console.log(JSON.stringify(patch("a", { volume: 0, label: "wind" })!));
console.log(JSON.stringify(patch("b", { label: null, mode: "loop", tags: ["x", "y"], fade: 0 })!));
console.log(JSON.stringify(patch("b", {})!), patch("c", { volume: 3 }));

type Shared = Pick<Emitter, "tags" | "label">;
const shared = (values: Partial<Shared>): void => { for (const emitter of emitters) Object.assign(emitter, values); };
shared({ tags: ["all"] });
console.log(emitters.map((e) => `${e.id} ${e.tags.join()} ${e.label}`).join("; "));
