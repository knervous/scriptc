// The Node the gate and the native suites run on: the version in .node-version, which CI installs (actions/setup-node
// with node-version-file). The suites judge compiled programs against Node's own output and the gate's oracles are
// Node runs, so another Node changes what passes: Node 26, for one, has no --experimental-transform-types.
//
// Another release of the same major line runs with a warning; another major is refused, unless SCRIPTW_ANY_NODE=1.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** The pinned version (".node-version", without a leading v), or null when the file is missing. */
export function pinnedNode(dir = root) {
  try { return fs.readFileSync(path.join(dir, ".node-version"), "utf8").trim().replace(/^v/, "") || null; }
  catch { return null; }
}

/** How `version` (process.version) stands against `pinned`: "ok", "warn" (same major) or "refuse", with a message. */
export function nodePinVerdict(version, pinned) {
  const running = version.replace(/^v/, "");
  if (pinned === null || running === pinned) return { verdict: "ok", message: "" };
  const major = (v) => v.split(".")[0];
  const fix = `switch with \`fnm use ${pinned}\` (or nvm, volta), or run \`fnm exec --using=${pinned} <command>\``;
  if (major(running) === major(pinned)) {
    return { verdict: "warn", message: `Node v${running}, not the pinned ${pinned} (.node-version, as CI): results should hold, but ${fix} to match CI exactly` };
  }
  return { verdict: "refuse", message: `Node v${running}: the gate and the native suites run on Node ${major(pinned)} (.node-version ${pinned}, as CI), and another Node judges programs differently; ${fix}, or set SCRIPTW_ANY_NODE=1 to run anyway` };
}

/** Checks this process's Node for `tool`: prints a warning, or exits with status 2 on a refusal (SCRIPTW_ANY_NODE=1
 * turns a refusal into a warning). */
export function requirePinnedNode(tool, env = process.env) {
  const { verdict, message } = nodePinVerdict(process.version, pinnedNode());
  if (verdict === "ok") return;
  if (verdict === "warn" || env.SCRIPTW_ANY_NODE === "1") {
    console.error(`${tool}: warning: ${message}`);
    return;
  }
  console.error(`${tool}: ${message}`);
  process.exit(2);
}
