// @known-defect(engine, native, native-any, production): the WasmGC emitter has no partial record views (upstream's are the LLVM backend's, record-views.ts): the assertion converts the literal to the wider type, so the native lanes throw at the cast for the first field it lacks, and the engine lane answers `in` true for a field the literal never wrote
// @known-defect-expect(engine): stdout: view 3 true false lens
// @known-defect-expect: run: exit:1 expected array
// A record literal asserted to a wider record type (a partial assertion) keeps the literal's own properties, as Node
// does: the fields it holds read back (a union-typed one included), and reflection (`in`, Object.keys, JSON) sees exactly
// the keys it wrote; a later write adds its key. Upstream lowers the assertion to a record view, which only the LLVM
// backend implements: on the WasmGC emitter the view is an ordinary checked conversion to the wider type.
interface Lens {
  zoom: number;
}

interface Shot {
  lens: Lens | null;
  title: string;
  frames: number[];
  rating?: number;
}

function framed(shot: Shot, lens: Lens | null): Shot {
  return lens ? ({ lens } as Shot) : shot;
}

function describe(label: string, shot: Shot): void {
  console.log(label, shot.lens?.zoom ?? "none", "title" in shot, "rating" in shot, Object.keys(shot).join(","), JSON.stringify(shot));
}

const base: Shot = { lens: null, title: "wide", frames: [1, 2] };
describe("base", framed(base, null));
describe("view", framed(base, { zoom: 3 }));
const titled = { lens: { zoom: 2 }, title: "close" } as Shot;
describe("titled", titled);
titled.rating = 5;
describe("rated", titled);
