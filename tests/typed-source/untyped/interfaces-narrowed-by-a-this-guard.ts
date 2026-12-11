// an interface narrowed by its own `this is` guard, whose class does not fit the narrowed type
interface Model { uri: string; lines: string[] }
interface Base { getId(): string; getSelection(): number | null }
interface Editor extends Base { getModel(): Model | null; hasModel(): this is Active; onDidChange(fn: (n: number) => void): { dispose(): void }; readonly options: { a: number }; getDom(): string | null }
interface Active extends Editor { getSelection(): number; getModel(): Model; getDom(): string }
class Widget implements Editor {
  private model: Model | null; readonly options = { a: 1 }; private readonly listeners: ((n: number) => void)[] = [];
  constructor(model: Model | null) { this.model = model; }
  getId(): string { return "w"; }
  getSelection(): number | null { return this.model ? this.model.lines.length : null; }
  getModel(): Model | null { return this.model; }
  getDom(): string | null { return this.model ? "<div>" : null; }
  hasModel(): this is Active { return this.model !== null; }
  onDidChange(fn: (n: number) => void): { dispose(): void } { this.listeners.push(fn); return { dispose: () => { this.listeners.length = 0; } }; }
  fire(n: number): void { for (const l of this.listeners) l(n); }
}
class Diff extends Widget { override getId(): string { return "diff"; } }
class Finder { private readonly editor: Active; constructor(editor: Active) { this.editor = editor; editor.onDidChange((n) => console.log("changed", n, this.editor.getModel().uri)); } find(text: string): number { return this.editor.getModel().lines.indexOf(text); } }
class Computer {
  private readonly editor: Editor; constructor(editor: Editor) { this.editor = editor; }
  private static decorations(editor: Active, n: number): string { return `${editor.getModel().uri} ${editor.getSelection() + n} ${editor.getDom().length}`; }
  compute(): string { if (!this.editor.hasModel()) return "none"; return Computer.decorations(this.editor, 1); }
}
interface Hover { compute(editor: Active): string }
const hover: Hover = { compute: (editor) => editor.getId() + editor.getModel().lines[0] };
for (const w of [new Widget({ uri: "u", lines: ["a", "b"] }), new Widget(null), new Diff({ uri: "d", lines: ["q"] })]) {
  console.log(new Computer(w).compute());
  const e: Editor = w;
  if (e.hasModel()) { const f = new Finder(e); console.log(f.find("b"), hover.compute(e)); w.fire(3); }
}
export {};
