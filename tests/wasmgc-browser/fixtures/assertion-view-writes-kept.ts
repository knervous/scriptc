// Writes through a binding of an asserted view that keeps the object itself
// (Node erases the assertion): a projection of a module record, a view the
// program also builds other records of, and downcasts of an interface value.
type Vec = { x: number; y: number; z: number };
type Beacon = { readonly origin: Vec; readonly hue: Vec; readonly radius: number };
const origin = { x: 0, y: 0, z: 0 };
const hue = { x: 0, y: 0, z: 0 };
const beacon: Beacon = { origin, hue, radius: 1 };
function aim(level: number): Beacon {
  const writable = beacon as { radius: number };
  origin.x = level;
  writable.radius = level > 0 ? level : 1;
  return beacon;
}
console.log("projection", aim(4).radius, beacon.radius, aim(-3).radius, beacon.origin.x);

type Ring = { radius: number; lit: boolean };
const rings: Ring[] = [{ radius: 2, lit: true }];
const loose: { radius: number } = { radius: 5 };
const twice = (r: { radius: number }): number => r.radius * 2;
function widen(by: number): number {
  const view = beacon as { radius: number };
  view.radius += by;
  return twice(beacon) + twice(rings[0]!) + twice(loose);
}
console.log("family", widen(3), beacon.radius);

interface Cache { hits: number }
interface Surface { readonly tone: number; label?: string; cache?: Cache; epoch: number }
interface Metal extends Surface { shine: number; layers?: string[] }
interface Matte extends Surface { grain: string; opacity?: number }
interface Slot { surface: Surface | null }
let built = 0;
const makeCache = (m: Metal): Cache => { built++; return { hits: m.shine }; };
const metal = (shine: number): Metal => ({ tone: shine + 1, epoch: 0, shine });
const matte = (grain: string): Matte => ({ tone: 2, epoch: 1, grain });
const slots: Slot[] = [{ surface: metal(3) }, { surface: matte("fine") }, { surface: null }];
function cached(slot: Slot): number {
  if (!slot.surface) return -1;
  if (!("shine" in slot.surface)) return -2;
  const m = slot.surface as Metal;
  const cache = (m.cache ??= makeCache(m)) as Cache;
  m.epoch++;
  return cache.hits + m.shine + m.tone;
}
for (const slot of slots) console.log("downcast", cached(slot), cached(slot), built);
console.log("kept", slots[0]!.surface!.cache?.hits, slots[0]!.surface!.epoch, slots[1]!.surface!.epoch);
export {};
