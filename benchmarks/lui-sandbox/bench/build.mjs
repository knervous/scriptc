// The sandbox's page bundle, shared by the dev server, the harness and the tests. LUI and the React adapter come from
// this repository's sources (packages/lui, packages/lui-react), as the framework benchmark takes LUI; React comes from
// this package's node_modules only (packages/lui-react imports 'react' too: one copy, or hooks break). Production React
// unless asked otherwise. esbuild is the workspace's (tsx's own dependency); nothing else is installed for it.
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const pkg = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const repo = path.resolve(pkg, "../..");
const require = createRequire(import.meta.url);
export const esbuild = createRequire(require.resolve("tsx/package.json"))("esbuild");

const modules = path.join(pkg, "node_modules");
export const alias = {
  react: path.join(modules, "react"),
  "react-dom": path.join(modules, "react-dom"),
  "react/jsx-runtime": path.join(modules, "react/jsx-runtime.js"),
  "react-dom/client": path.join(modules, "react-dom/client.js"),
};

/** @scriptw/lui and @scriptw/lui-react from their sources, LUI with its page DOM module. */
export const workspacePackages = {
  name: "workspace-packages",
  setup(b) {
    const lui = path.join(repo, "packages/lui");
    b.onResolve({ filter: /^@scriptw\/lui$/ }, () => ({ path: path.join(lui, "src/index.ts") }));
    b.onResolve({ filter: /^@scriptw\/lui\/dom-host$/ }, () => ({ path: path.join(lui, "src/stream/dom-stream/src/dom-host.js") }));
    // LUI's DOM module from its sources (the package's default condition points at its built dist/).
    b.onResolve({ filter: /^#dom$/ }, () => ({ path: path.join(lui, "src/dom.ts") }));
    b.onResolve({ filter: /^@scriptw\/lui-react$/ }, () => ({ path: path.join(repo, "packages/lui-react/src/index.ts") }));
  },
};

export function options({ dev = false, entry = path.join(pkg, "src/page.ts"), stdin = null } = {}) {
  return {
    ...(stdin ? { stdin: { contents: stdin, resolveDir: path.join(pkg, "src"), loader: "ts" } } : { entryPoints: [entry] }),
    bundle: true, format: "iife", platform: "browser", target: "es2022", logLevel: "error",
    jsx: "automatic", jsxImportSource: "react", alias, plugins: [workspacePackages],
    define: { "process.env.NODE_ENV": JSON.stringify(dev ? "development" : "production") },
    minify: !dev,
  };
}

/** The page bundle, as text. */
export async function bundle(dev = false) {
  const r = await esbuild.build({ ...options({ dev }), write: false });
  return r.outputFiles[0].text;
}
