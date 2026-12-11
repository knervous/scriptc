// `new VerticalViewItem(view, size)` where `class VerticalViewItem<C, V extends IView<C>> extends ViewItem<C, V>` and nothing the
// constructor takes names C (VS Code's SplitView): TypeScript gives C `unknown`, and the item goes into the `ViewItem<C, V>[]` of the
// SplitView around it. That list holds it, as it does items made with their type arguments written.
export {};
interface IView<C> { readonly minimumSize: number; layout(size: number, offset: number, context: C | undefined): void; readonly id: string }
abstract class ViewItem<C, V extends IView<C>> {
  protected size: number;
  readonly view: V;
  constructor(view: V, size: number) { this.view = view; this.size = size; }
  abstract layoutContainer(offset: number): string;
  layout(offset: number, context: C | undefined): string { this.view.layout(this.size, offset, context); return this.layoutContainer(offset); }
}
class VerticalViewItem<C, V extends IView<C>> extends ViewItem<C, V> { layoutContainer(offset: number): string { return "top " + offset + " " + this.view.id; } }
class HorizontalViewItem<C, V extends IView<C>> extends ViewItem<C, V> { layoutContainer(offset: number): string { return "left " + offset + " " + this.view.id; } }
class Pane implements IView<number> {
  readonly minimumSize = 10; readonly id: string; laid = 0;
  constructor(id: string) { this.id = id; }
  layout(size: number, offset: number, context: number | undefined): void { this.laid += size + offset + (context ?? 0); }
}
class SplitView<C = undefined, V extends IView<C> = IView<C>> {
  private viewItems: ViewItem<C, V>[] = [];
  private readonly vertical: boolean;
  constructor(vertical: boolean) { this.vertical = vertical; }
  addView(view: V, size: number, index = this.viewItems.length): number {
    const item = this.vertical ? new VerticalViewItem(view, size) : new HorizontalViewItem(view, size);
    this.viewItems.splice(index, 0, item);
    return this.viewItems.length;
  }
  layout(context: C | undefined): string { let offset = 0; return this.viewItems.map((item) => item.layout(offset += 5, context)).join(", "); }
}
const across = new SplitView<number, Pane>(false), down = new SplitView<number, Pane>(true);
console.log(across.addView(new Pane("a"), 20), across.addView(new Pane("b"), 30, 0), down.addView(new Pane("c"), 40));
console.log(across.layout(1), "|", down.layout(undefined));
const other = new SplitView(true);
other.addView({ minimumSize: 1, id: "x", layout() {} }, 5);
console.log(other.layout(undefined));
