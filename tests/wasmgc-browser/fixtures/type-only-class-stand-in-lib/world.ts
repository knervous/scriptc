/** A node points back at its world, so a world can be part of a cycle. */
export class Node {
  readonly world: World;
  constructor(world: World) { this.world = world; }
}
export class World {
  objects = 0;
  nodes: Node[] = [];
  add(n: number): number { this.objects += n; this.nodes.push(new Node(this)); return this.objects; }
}
/** An interface that only a class of the program fills, also in a cycle. */
export interface View { readonly name: string; parent: View | null; path(): string }
export class PlainView implements View {
  readonly name: string;
  parent: View | null = null;
  constructor(name: string) { this.name = name; }
  path(): string { return this.parent === null || this.parent === this ? this.name : `${this.parent.path()}/${this.name}`; }
}
