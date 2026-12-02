// A registry built before the table holds the function that reads it, as the bundle orders a UI renderer's examples, so the
// table may be read before its initializer runs.
var registry = { label };
function label(wave) {
  return waves.find(([value]) => value === wave)[1].toUpperCase();
}
var waves = [["sine", "Sine"], ["tri", "Tri"], ["saw", "Saw"], ["pulse", "Pulse"]];
export function run(out) {
  const options = waves.map(([value, label]) => ({ value, label }));
  out(JSON.stringify(options[1]));
  const voice = { wave: "tri" };
  out(waves.find(([value]) => value === voice.wave)[1].toUpperCase());
  out(`${registry.label("tri")} ${label("pulse")}`);
  const hit = waves.find(([value]) => value === "saw")[0];
  out(hit);
  try {
    label("square");
    out("no throw");
  } catch (e) {
    out(`${e instanceof TypeError} ${e.constructor.name}`);
  }
}
