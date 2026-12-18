// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
/** One dependency's native compilation outcome.
 *
 * The frontend carries these statuses while it walks the npm-static ladder
 * (npm-static-ladder.ts), so the type lives here, in a module with no
 * imports. Taking it from coverage/report.ts would put that report's
 * imports — the diagnostics renderer, the lowering types and the wasm
 * discovery — into the import graph of every frontend load. */
export interface NpmStaticStatus {
  package: string;
  /** "static": compiled into the program. "fallback": left to the island,
   * where a --dynamic executable's posture (runFrontend) serves its imports.
   * "refused": left out of a program that has no island to serve it (the
   * library posture); the build stops on it unless the package runs in a
   * Node island or the build embeds the engine. */
  status: "static" | "fallback" | "refused";
  /** The first reason the package is not static (fallback and refused rows). */
  detail?: string;
  /** How to act on the refusal, when there is a specific remedy. */
  hint?: string;
}
