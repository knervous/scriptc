// A call typed `never` where a value is expected (a UI renderer's stage validators: `typeof value === "number" ? value :
// fail(path, "a number")`, an array map's fallback, a string): the call throws; valid inputs pass through.
// Same output as Node.
const fail = (path: string, what: string): never => { throw new Error(`Stage scene ${path} requires ${what}`); };
const finite = (value: unknown, path: string, min = -1e6, max = 1e6): number =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max ? value : fail(path, `a number in ${min}..${max}`);
const colour = (value: unknown, path: string): string => (typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fail(path, "a #rrggbb colour"));
const numbers = (value: unknown, path: string, length: number, min = -1e6) =>
  (Array.isArray(value) && value.length === length ? value.map((part, index) => finite(part, `${path}[${index}]`, min)) : fail(path, `${length} numbers`));
console.log(finite(3, "x"), colour("#a0b0c0", "c"), numbers([1, 2], "v", 2).join(","));
for (const run of [() => finite("3", "camera.fov"), () => colour("red", "backdrop.colour"), () => numbers([1], "camera.vanish", 2)]) {
  try { run(); } catch (error) { console.log((error as Error).message); }
}
