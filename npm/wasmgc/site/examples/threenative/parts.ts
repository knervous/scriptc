// Members written by hand, which the bindings generator puts in the class of the same name (only the members are read;
// this file is never compiled on its own). The hierarchy: a parent's wrapper holds its children's wrappers, so a mesh
// the scene shows stays alive while the engine draws it.
class Object3D {
  parent: Object3D | null = null;
  readonly children: Object3D[] = [];
  add(...objects: Object3D[]): this {
    for (const child of objects) {
      if (child.parent !== null) child.parent.remove(child);
      pushObject(child);
      invoke(this.handle, "add", 1);
      child.parent = this;
      this.children.push(child);
    }
    return this;
  }
  remove(...objects: Object3D[]): this {
    for (const child of objects) {
      const at = this.children.indexOf(child);
      if (at < 0) continue;
      pushObject(child);
      invoke(this.handle, "remove", 1);
      this.children.splice(at, 1);
      child.parent = null;
    }
    return this;
  }
}
