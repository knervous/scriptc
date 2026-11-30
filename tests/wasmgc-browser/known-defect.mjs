// Pins a known defect's expected failure to a signature, so that an unrelated
// failure (a compiler crash, another runtime error, an output regression)
// cannot satisfy a `// @known-defect` marker. Pure: no compiler, no I/O.
//
//   // @known-defect-expect: compile: <diagnostic substring>
//   // @known-defect-expect: run: <outcome> <error substring>
//   // @known-defect-expect: stdout: <substring of the wrong output>
//   // @known-defect-expect(<lanes>): ...   a lane's own signature, when the defect fails differently by lane: the first
//       directive whose lanes include the gate's lane (or that names none) is the signature there.
//
// `outcome` is an exact gate outcome (exit:1, signal:SIGABRT, timeout, ...). With a run signature, a strict release
// build that refuses at compile time with a diagnostic containing the text is the same defect (the dev build's fence,
// refused where a strict release build refuses every reachable fence).

/** Parses the `@known-defect-expect` directive that applies in `lane` (the first whose lane list includes it, or that
 * names none; without a lane, the first that names none); null when none applies. */
export function parseKnownDefectExpect(src, lane) {
  const lines = [...src.matchAll(/^\/\/ @known-defect-expect(?:\(([^)]*)\))?: (.+)$/gm)];
  const applies = (list) => list === undefined || (lane !== undefined && list.split(",").map((x) => x.trim()).includes(lane));
  const raw = lines.find((m) => applies(m[1]))?.[2]?.trim();
  if (raw === undefined) return null;
  const compile = /^compile: (.+)$/.exec(raw);
  if (compile) return { phase: "compile", text: compile[1].trim() };
  const stdout = /^stdout: (.+)$/.exec(raw);
  if (stdout) return { phase: "stdout", text: stdout[1].trim() };
  const run = /^run: (\S+) (.+)$/.exec(raw);
  if (run) return { phase: "run", outcome: run[1], text: run[2].trim() };
  return { phase: "invalid", raw };
}

const describe = (b) => {
  if (b.crashed) return `compiler crash (${(b.diagnostics ?? []).join(" | ")})`;
  if (b.compiled === false) return `compile failed: ${(b.diagnostics ?? []).join(" | ") || "no diagnostic"}`;
  if (b.compiled === true) return `ran to ${b.outcome}, stdout ${JSON.stringify(b.stdout)}, error ${JSON.stringify(b.error ?? "")}`;
  return "no result";
};

/**
 * Judges every build of a known-defect fixture against its signature. Each
 * build must FAIL and fail exactly as the signature says. With strictRelease
 * (--strict-release, --production), a run signature whose text is a fence a
 * dev build throws at run time also accepts the strict release build's compile
 * refusal of that operation: a diagnostic containing the same text.
 * @returns {{ ok: boolean, why?: string }}
 */
export function judgeKnownDefect(builds, signature, { strictRelease = false } = {}) {
  if (!signature) return { ok: false, why: "known defect: no @known-defect-expect signature" };
  if (signature.phase === "invalid") return { ok: false, why: `malformed @known-defect-expect: ${signature.raw}` };
  if (!builds.length) return { ok: false, why: "known defect: no builds to judge" };
  for (const b of builds) {
    const at = `[${b.mode}]`;
    if (b.ok === true) return { ok: false, why: `unexpected pass: known defect no longer reproduces ${at}: remove its @known-defect directive` };
    const differently = `known defect failed differently ${at}: ${describe(b)}`;
    if (signature.phase === "compile") {
      if (b.crashed || b.compiled !== false) return { ok: false, why: `${differently} (want compile diagnostic containing ${JSON.stringify(signature.text)})` };
      if (!(b.diagnostics ?? []).some((d) => d.includes(signature.text))) return { ok: false, why: `${differently} (want diagnostic containing ${JSON.stringify(signature.text)})` };
    } else if (signature.phase === "stdout") {
      // A wrong-output defect: it runs to exit:0 and prints the pinned wrong text.
      if (b.crashed || b.compiled !== true || b.outcome !== "exit:0") return { ok: false, why: `${differently} (want exit:0 with stdout containing ${JSON.stringify(signature.text)})` };
      if (!(b.stdout ?? "").includes(signature.text)) return { ok: false, why: `${differently} (want stdout containing ${JSON.stringify(signature.text)})` };
    } else {
      // A strict release build (--strict-release, --production) refuses at compile time the fence a dev build reaches at
      // run time; its diagnostic carries the fence's text: the same defect.
      if (strictRelease && b.mode === "release" && !b.crashed && b.compiled === false && (b.diagnostics ?? []).some((d) => d.includes(signature.text))) continue;
      if (b.crashed || b.compiled !== true) return { ok: false, why: `${differently} (want run ${signature.outcome}, error containing ${JSON.stringify(signature.text)})` };
      if (b.outcome !== signature.outcome) return { ok: false, why: `${differently} (want outcome ${signature.outcome})` };
      if (!(b.error ?? "").includes(signature.text)) return { ok: false, why: `${differently} (want error containing ${JSON.stringify(signature.text)})` };
    }
  }
  return { ok: true };
}
