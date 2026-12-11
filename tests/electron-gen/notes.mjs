// What project-gen --electron --native's notes mean to tests/electron-gen/run-native.mjs. A note is information: what
// the build decided, or what it could not do and how to get it. The kinds below say the test app's build is not the
// one the test means to check (an archive, a worker, a port, an asset or a precompiled module it should have, or a
// path it should not hold), so they fail the run. Any other note is printed and the run goes on: a note the build adds
// later is information until it is declared here. Refusals are not notes: the build fails on one, or, partial, leaves a
// fence, which run-native.mjs fails on by itself.
export const UNEXPECTED_NOTES = [
  { kind: "no link arguments for the host", test: /^no link arguments for the host archive/ },
  { kind: "no network host archive", test: /^no host archive with the network/ },
  { kind: "a worker left out", test: /^no worker |^packageWorkers: |starts a worker from a blob URL/ },
  { kind: "a scaffold setting that differs from the app's", test: /differs from the app's tsconfig|differs from the program's/ },
  { kind: "a port that keeps its npm build", test: / keeps its npm build: / },
  { kind: "a stylesheet the page does not link", test: / imports stylesheets: link / },
  { kind: "an asset not shipped", test: / not shipped: / },
  { kind: "WebAssembly not precompiled", test: /not precompiled/ },
  { kind: "a build machine's path in the executable", test: /names the machine it was built on|paths? in your home folder/ },
];

/** The notes `UNEXPECTED_NOTES` declares, with their kinds, and the rest, which are information. */
export function sortNotes(notes) {
  const unexpected = [], information = [];
  for (const note of notes) {
    const declared = UNEXPECTED_NOTES.find((u) => u.test.test(note));
    if (declared) unexpected.push({ kind: declared.kind, note });
    else information.push(note);
  }
  return { unexpected, information };
}
