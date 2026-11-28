// A cache of compiled objects held through WeakRefs, with a FinalizationRegistry that drops an entry once its object is
// collected, the way a renderer tracks the geometries it uploaded.
export class Geometry {
  constructor(id) { this.id = id; this.uploads = 0; }
}
export function makeTracker() {
  const refs = {};
  const dropped = [];
  const registry = new FinalizationRegistry((id) => { dropped.push(id); delete refs[id]; });
  return {
    track(geometry) {
      if (refs[geometry.id] !== undefined) return false;
      refs[geometry.id] = new WeakRef(geometry);
      registry.register(geometry, geometry.id, geometry);
      return true;
    },
    untrack(geometry) {
      registry.unregister(geometry);
      delete refs[geometry.id];
    },
    upload() {
      let live = 0;
      for (const id in refs) {
        const geometry = refs[id].deref();
        if (geometry !== undefined) { geometry.uploads++; live++; }
      }
      return live;
    },
    ids() { return Object.keys(refs).join(","); },
    dropped,
  };
}
