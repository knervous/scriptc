// @native-only: the engine dyn model has no runtime freeze of a compiled record
// A typed record that took an undeclared key (through a cast) and was then frozen refuses every later write in strict
// code: Node throws TypeError and the record keeps its values.
type Point = { x: number; y: number };

function attempt(label: string, write: () => void): void {
  try {
    write();
    console.log(label, "ok");
  } catch (error) {
    console.log(label, (error as Error).name);
  }
}

const point: Point = { x: 1, y: 2 };
(point as unknown as Record<string, unknown>)["tag"] = "origin";
Object.freeze(point);
console.log("frozen", Object.isFrozen(point));
attempt("declared", () => { (point as { x: number }).x = 5; });
attempt("undeclared", () => { (point as unknown as Record<string, unknown>)["tag"] = "moved"; });
attempt("added", () => { (point as unknown as Record<string, unknown>)["z"] = 3; });
console.log(JSON.stringify(point), point.x);

export {};
