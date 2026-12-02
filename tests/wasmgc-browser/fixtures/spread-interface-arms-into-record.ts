// @options: {"interfaceClassArms": true}
// A spread of a value typed by an interface that several record shapes implement (interface class arms), with
// overrides, built into one closed record (a UI renderer's motion: `timing: { ...timing, delay: timeline.delay, iterations:
// ..., direction: ..., fill: "both" as const, easing: timing.easing ?? "linear" }`). Same output as Node.
interface Timing { duration: number; delay?: number; iterations?: number; direction?: "normal" | "alternate"; easing?: string; fill?: "both" }
function compile(timing: Timing) {
  const copy = { ...timing };
  const delay = copy.delay ?? 0, iterations = copy.iterations ?? 1, direction = copy.direction ?? "normal";
  return { timing: { ...copy, delay, iterations, direction, fill: "both" as const, easing: copy.easing ?? "linear" } };
}
const a = compile({ duration: 100 });
const b = compile({ duration: 200, delay: 50, easing: "ease-in", direction: "alternate" });
// (Fields printed by name: a spread into a closed record keeps that record's field order, a documented divergence.)
const show = (t: typeof a.timing) => [t.duration, t.delay, t.iterations, t.direction, t.fill, t.easing].join(",");
console.log(show(a.timing), show(b.timing));
