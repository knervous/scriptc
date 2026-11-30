export const STALE = new (class StaleError extends Error {
  name = "StaleError";
  message = "the work was re-run";
})();

class Tagged extends Error {
  name = "Tagged";
  /** @param {string} m */
  constructor(m) { super(m); }
}

export function run(log) {
  log(STALE.name + ": " + STALE.message + " " + (STALE instanceof Error) + " " + String(STALE));
  const t = new Tagged("bad");
  log(t.name + " " + t.message + " " + String(t));
  try { throw t; } catch (e) { log("caught " + e.name); }
}
