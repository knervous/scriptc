// Instances of a generic class that generic code makes in a list (`renderers.map((r) => new AsyncDataTreeRenderer(r, …))` in
// VS Code's AsyncDataTree) and hands on as a list of the interface the class implements, with other type arguments (the class
// is a `Renderer<DataNode<T>, Wrapped<Template>>`, the list one of `Renderer<DataNode<T>, unknown>`): their methods are called
// through the list.
export {};
interface TreeNode<T> { readonly element: T; readonly depth: number }
interface Renderer<T, Template> {
  readonly templateId: string;
  renderTemplate(container: string[]): Template;
  renderElement(node: TreeNode<T>, index: number, template: Template): void;
}
interface DataNode<T> { readonly element: T; readonly id: string }
interface Wrapped<Template> { readonly templateData: Template; count: number }

class WrapRenderer<T, Template> implements Renderer<DataNode<T>, Wrapped<Template>> {
  readonly templateId: string;
  private readonly renderer: Renderer<T, Template>;
  private readonly prefix: string;
  constructor(renderer: Renderer<T, Template>, prefix: string) { this.renderer = renderer; this.prefix = prefix; this.templateId = renderer.templateId; }
  renderTemplate(container: string[]): Wrapped<Template> { return { templateData: this.renderer.renderTemplate(container), count: 0 }; }
  renderElement(node: TreeNode<DataNode<T>>, index: number, template: Wrapped<Template>): void {
    template.count++;
    this.renderer.renderElement({ element: node.element.element, depth: node.depth }, index, template.templateData);
    console.log(this.prefix + node.element.id + " #" + template.count);
  }
}

class List<T> {
  private readonly templates = new Map<string, unknown>();
  private readonly renderers: Renderer<T, unknown>[];
  constructor(renderers: Renderer<T, unknown>[]) { this.renderers = renderers; }
  render(templateId: string, element: T, index: number): void {
    const renderer = this.renderers.find((r) => r.templateId === templateId)!;
    let template = this.templates.get(templateId);
    if (template === undefined) this.templates.set(templateId, template = renderer.renderTemplate([]));
    renderer.renderElement({ element, depth: 1 }, index, template);
  }
}

class DataTree<T> {
  readonly list: List<DataNode<T>>;
  constructor(renderers: Renderer<T, unknown>[], prefix: string) {
    this.list = new List(renderers.map((r) => new WrapRenderer(r, prefix)));
  }
}

interface Label { readonly lines: string[] }
class LineRenderer implements Renderer<number, Label> {
  readonly templateId: string;
  constructor(templateId: string) { this.templateId = templateId; }
  renderTemplate(container: string[]): Label { container.push(this.templateId); return { lines: container }; }
  renderElement(node: TreeNode<number>, index: number, template: Label): void {
    template.lines.push("line " + node.element);
    console.log(this.templateId + " " + index + " " + node.element + " at depth " + node.depth + ": " + template.lines.join("|"));
  }
}

const tree = new DataTree<number>([new LineRenderer("file"), new LineRenderer("ref")], "id#");
tree.list.render("ref", { element: 5, id: "2" }, 0);
tree.list.render("file", { element: 7, id: "3" }, 1);
tree.list.render("ref", { element: 9, id: "4" }, 2);
