// The browser lane in a module Worker (probe.js ?worker=1): the same rows and threads probe as the page, from a
// dedicated worker's realm. Posts { realm, engine, rows, failures, threads? } back.
import * as host from "/dist/backend/wasmgc/host.js";
import * as caps from "/dist/backend/wasmgc/capabilities.js";
import { laneRows, realm, threadsProbe } from "./lane-core.js";

const query = new URLSearchParams(location.search);
try {
  const golden = await (await fetch("/expected.json")).json();
  const modules = (query.get("mods") ?? "").split(",").filter(Boolean);
  const read = async (file) => new Uint8Array(await (await fetch(`/out/${file}`)).arrayBuffer());
  const result = { realm: realm(host, caps), ...(await laneRows({ host, caps, golden, modules, read })) };
  if (query.has("threads")) {
    const app = query.get("threads");
    result.threads = await threadsProbe({ host, binary: await read(`threads/${app}.wasm`), driver: await import(`/app/${app}/threaded.mjs`) });
  }
  self.postMessage(result);
} catch (e) {
  self.postMessage({ error: String(e?.stack ?? e), failures: 1 });
}
