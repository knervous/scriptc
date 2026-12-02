// A registered-symbol flag written on the page's window (Radix UI marks `window[Symbol.for("radix-ui")]`), read back
// through the same registry key.
export function run(out) {
  const key = Symbol.for("scriptw-fixture-flag");
  out(String(window[key]));
  window[Symbol.for("scriptw-fixture-flag")] = true;
  out(`${window[key]} ${window[Symbol.for("scriptw-fixture-flag")] === true}`);
}
