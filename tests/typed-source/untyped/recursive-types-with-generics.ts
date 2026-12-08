// An interface that reaches itself and names a generic class keeps its typed layout: its members aren't untyped, and the
// same object is seen from each of the types that mention it.
class Emitter<T> {
  private readonly heard: ((e: T) => void)[] = [];
  on(f: (e: T) => void): void { this.heard.push(f); }
  fire(e: T): void { for (const f of this.heard) f(e); }
}
interface Edit { readonly at: number; readonly text: string; readonly model: Model }
interface View { readonly model: Model | null; readonly changed: Emitter<Edit> }
interface Model {
  readonly id: string;
  length: number;
  readonly changed: Emitter<Edit>;
  readonly views: View[];
  attach(view: View): void;
  edit(at: number, text: string): Edit;
}
class Text implements Model {
  length = 0;
  readonly changed = new Emitter<Edit>();
  readonly views: View[] = [];
  constructor(id: string) { this.id = id; }
  readonly id: string;
  attach(view: View): void { this.views.push(view); }
  edit(at: number, text: string): Edit {
    this.length += text.length;
    const e: Edit = { at, text, model: this };
    this.changed.fire(e);
    for (const v of this.views) v.changed.fire(e);
    return e;
  }
}
const model: Model = new Text("a");
const view: View = { model, changed: new Emitter<Edit>() };
model.attach(view);
let seen = "";
model.changed.on((e) => { seen += `m${e.at}${e.text}${e.model.length}`; });
view.changed.on((e) => { seen += `v${e.model === view.model}`; });
const made = model.edit(2, "xyz");
console.log(seen, made.model === model, model.views[0] === view, view.model?.id);
