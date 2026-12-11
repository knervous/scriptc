// Collections that subclasses narrow. A base class declares `abstract children: Map<string, Tree>` (or a Set, or a list) and
// each subclass stores its own element type, as Monaco's outline tree does; a subclass also assigns its field a map of a
// narrower type (`this.children = this.groups`). Calls and reads through the base reach the subclass's collection itself.
export {};
abstract class Tree {
  abstract id: string;
  abstract children: Map<string, Tree>;
  remove(): void { console.log("remove", this.id); }
  static findId(name: string, container: Tree): string {
    let id = name;
    for (let i = 0; container.children.get(id) !== undefined; i++) id = name + "_" + i;
    return id;
  }
  static size(element: Tree): number {
    let n = 1;
    for (const [, child] of element.children) n += Tree.size(child);
    return n;
  }
}
class Leaf extends Tree {
  children = new Map<string, Leaf>();
  readonly id: string; readonly line: number;
  constructor(id: string, line: number) { super(); this.id = id; this.line = line; }
}
class Group extends Tree {
  children = new Map<string, Leaf>();
  readonly id: string;
  constructor(id: string) { super(); this.id = id; }
  first(): number { for (const [, leaf] of this.children) return leaf.line; return -1; }
}
class Model extends Tree {
  readonly id = "root";
  protected groups = new Map<string, Group>();
  children = new Map<string, Group | Leaf>();
  static create(names: string[]): Model {
    const model = new Model(), group = new Group(Tree.findId("g", model));
    model.groups.set(group.id, group);
    names.forEach((name, line) => { const leaf = new Leaf(Tree.findId(name, group), line); group.children.set(leaf.id, leaf); });
    const extra: Tree = model;
    extra.children.set("x", new Leaf("x", 99));
    console.log([...model.children.keys()].join(), Tree.size(model), Tree.findId("x", model));
    model.flatten();
    return model;
  }
  flatten(): void {
    if (this.groups.size === 1) this.children = this.groups;
    for (const [, child] of this.children) console.log(child.id, child instanceof Group ? child.first() : child.line);
  }
}
const model = Model.create(["a", "b", "a"]);
const base: Tree = model;
console.log(Tree.size(base), [...base.children.keys()].join(), Tree.findId("g", base));
for (const [, child] of base.children) for (const [id] of child.children) console.log(id);
{
abstract class Shape { abstract readonly name: string; area(): number { return 1; } }
class Square extends Shape { readonly name = "square"; side = 2; area(): number { return this.side * this.side; } }
class Circle extends Shape { readonly name = "circle"; r = 1; }
abstract class Layer {
  abstract shapes: Shape[];
  abstract tags: Set<Shape>;
  total(): number { let n = 0; for (const s of this.shapes) n += s.area(); return n; }
  add(s: Shape): number { this.shapes.push(s); this.tags.add(s); return this.shapes.length * 10 + this.tags.size; }
  names(): string { return this.shapes.map((s) => s.name).join() + "|" + [...this.tags].map((s) => s.name).join(); }
}
class Squares extends Layer { shapes: Square[] = [new Square()]; tags = new Set<Square>(); biggest(): number { return Math.max(...this.shapes.map((s) => s.side)); } }
class Mixed extends Layer { shapes: (Square | Circle)[] = []; tags = new Set<Square | Circle>(); }
const layers: Layer[] = [new Squares(), new Mixed()];
for (const layer of layers) console.log(layer.add(new Square()), layer.total(), layer.names());
const sq = layers[0] as Squares;
console.log(sq.biggest(), sq.shapes.length, sq.tags.size, layers[1]!.add(new Circle()), layers[1]!.names());
}
