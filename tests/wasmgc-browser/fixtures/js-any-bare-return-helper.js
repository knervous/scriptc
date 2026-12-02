function pick(e) {
  let t = e?.controller ?? e?.fallback?.controller;
  if (t === null) return "null";
  if (!(t instanceof AbortController)) return;
  return t.signal.aborted ? void 0 : t;
}
export function run(out) {
  const shown = (r) => r instanceof AbortController ? `controller ${r.signal.aborted}` : String(r);
  const live = new AbortController(), done = new AbortController();
  done.abort();
  out([pick({ controller: live }), pick({ fallback: { controller: live } }), pick({ controller: done }), pick({ controller: "s" }), pick(undefined), pick({ controller: null })].map(shown).join(" | "));
}
