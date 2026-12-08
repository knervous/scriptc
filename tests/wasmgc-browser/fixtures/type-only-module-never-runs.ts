// A class imported only as a type brings neither its module nor the modules that one imports into the program: nothing in
// them runs, so code there the compiler cannot compile is no refusal. An import whose value is used, and an import written
// for its side effects alone, still run, in order.
import "./type-only-module-never-runs-lib/side.ts";
import type { Model } from "./type-only-module-never-runs-lib/model.ts";
import { Level, twice } from "./type-only-module-never-runs-lib/barrel.ts";
class View { model: Model | null = null; level = new Level(2); }
const view = new View();
function describe(model: Model | null): string { return model === null ? "no model" : model.title(); }
console.log(describe(view.model), view.level.value, twice(21));
