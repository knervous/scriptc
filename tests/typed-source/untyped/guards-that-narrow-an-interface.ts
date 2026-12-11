// `hasModel(): this is Active` lets an Editor go where an Active is expected, although Editor's own getModel still answers `| null`.
interface Model { readonly text: string }
interface IEditor { getModel(): Model | null; hasModel(): this is Active; readonly id: number }
interface Active extends IEditor { getModel(): Model }
class TextModel implements Model { readonly text: string; constructor(text: string) { this.text = text; } }
class Editor implements IEditor {
  model: Model | null = null; readonly id = 4;
  getModel(): Model | null { return this.model; }
  hasModel(): this is Active { return this.model !== null; }
}
class State { readonly at: number; readonly editor: Active; constructor(editor: Active) { this.editor = editor; this.at = editor.getModel().text.length; } }
function run(editor: IEditor): string {
  if (!editor.hasModel()) return "none";
  const state = new State(editor);
  return `${state.at} ${state.editor.id} ${state.editor === editor}`;
}
const editor = new Editor();
console.log(run(editor));
editor.model = new TextModel("hello");
console.log(run(editor));
// By a function; a class without the members the guard promises is never one.
interface Shape { readonly kind: string }
interface Round extends Shape { readonly radius: number | string }
class Circle implements Shape { readonly kind: string = "circle"; radius: number | string | undefined = 2; }
class Square implements Shape { readonly kind: string = "square"; }
const isRound = (shape: Shape): shape is Round => shape.kind === "circle";
const grow = (round: Round): string => `${round.kind} ${round.radius}`;
for (const shape of [new Circle(), new Square()] as Shape[]) console.log(isRound(shape) ? grow(shape) : shape.kind);
export {};
