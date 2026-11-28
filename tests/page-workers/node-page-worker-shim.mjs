// The Node side of the page-worker programs: Node has no page `Worker`, so this
// shim gives one over node:worker_threads with a page's semantics: the worker
// module runs with `self`, `postMessage` and `onmessage` on its global scope,
// messages reach it after its top-level code has run, and the page's Worker
// delivers `{ data }` events to `onmessage`. A `?worker` import's default
// export is that module's Worker constructor.
//
//   node --import ./tests/page-workers/node-page-worker-shim.mjs <main.ts>
import { registerHooks } from "node:module";
import { Worker as NodeWorker } from "node:worker_threads";

const bootstrap = new URL("./node-page-worker-bootstrap.mjs", import.meta.url);

export class PageWorker {
  #worker;
  onmessage = null;
  constructor(url) {
    this.#worker = new NodeWorker(bootstrap, { workerData: { href: String(url instanceof URL ? url.href : url) } });
    this.#worker.on("message", (data) => this.onmessage?.({ data }));
  }
  postMessage(value) {
    this.#worker.postMessage(value);
  }
  terminate() {
    void this.#worker.terminate();
  }
}

globalThis.Worker = PageWorker;

const shim = import.meta.url;
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.endsWith("?worker")) {
      const target = new URL(specifier.slice(0, -"?worker".length), context.parentURL).href;
      return { url: `${target}?page-worker`, shortCircuit: true };
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.endsWith("?page-worker")) {
      const target = url.slice(0, -"?page-worker".length);
      return {
        format: "module",
        shortCircuit: true,
        source: `import { PageWorker } from ${JSON.stringify(shim)};\n` +
          `export default class extends PageWorker { constructor() { super(${JSON.stringify(target)}); } }\n`,
      };
    }
    return next(url, context);
  },
});
