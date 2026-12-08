import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { lazyStylesheets, scaffoldConfig } from "./electron-native.js";

const scratch: string[] = [];
afterEach(() => { for (const dir of scratch.splice(0)) rmSync(dir, { recursive: true, force: true }); });

function write(file: string, text: string): void {
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, text);
}

// A layer's tsconfig lists a `types` package that only its own folder's node_modules holds (a renderer's bundler types):
// the scaffold, in another folder, takes the package's declaration file in `include`, as the layer's config resolves it.
// A name the scaffold's folder reaches stays a `types` name.
test("a layer's types the scaffold's folder cannot resolve join as their declaration files", () => {
  const app = realpathSync(mkdtempSync(join(tmpdir(), "scaffold-types-")));
  scratch.push(app);
  write(join(app, "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, types: ["shared-env"] }, include: ["src"] }));
  write(join(app, "src/main.ts"), "export {};\n");
  write(join(app, "node_modules/shared-env/package.json"), JSON.stringify({ name: "shared-env", types: "index.d.ts" }));
  write(join(app, "node_modules/shared-env/index.d.ts"), "declare const sharedEnv: string;\n");
  write(join(app, "ui/tsconfig.json"), JSON.stringify({ compilerOptions: { types: ["page-env/client"] }, include: ["."] }));
  write(join(app, "ui/main.ts"), "export {};\n");
  write(join(app, "ui/node_modules/page-env/package.json"), JSON.stringify({ name: "page-env" }));
  write(join(app, "ui/node_modules/page-env/client.d.ts"), "declare module \"*?url\" { const url: string; export default url; }\n");
  const gen = join(app, ".scriptw/native-src");
  mkdirSync(gen, { recursive: true });
  const config = scaffoldConfig(app, gen, [join(app, "src/main.ts"), join(app, "ui/main.ts")], []) as {
    compilerOptions: { types: string[] }; include: string[];
  };
  expect(config.compilerOptions.types).toContain("shared-env");
  expect(config.compilerOptions.types).not.toContain("page-env/client");
  expect(config.include).toContain("../../ui/node_modules/page-env/client.d.ts");
});

// A bundler's output: the HTML links the entry's stylesheet, and each lazily imported chunk has one its JavaScript
// loads by name. A stylesheet another page links is that page's, and one no script names (a theme) is the app's to load.
test("a built page's lazy stylesheets are the ones its scripts load by name", () => {
  const dist = realpathSync(mkdtempSync(join(tmpdir(), "lazy-styles-")));
  scratch.push(dist);
  write(join(dist, "index.html"), `<link rel="stylesheet" crossorigin href="./assets/index-a1.css"><script type="module" src="./assets/index-a1.js"></script>`);
  write(join(dist, "about.html"), `<link href='./assets/about-b2.css' rel='stylesheet'>`);
  for (const f of ["index-a1.css", "about-b2.css", "report-c3.css", "chart-d4.css", "dark.css"]) write(join(dist, "assets", f), "");
  write(join(dist, "assets/index-a1.js"), `m.f=["assets/report-c3.js","assets/report-c3.css","assets/chart-d4.css","assets/about-b2.css"]`);
  expect(lazyStylesheets(join(dist, "index.html")).map((c) => c.href)).toEqual(["./assets/chart-d4.css", "./assets/report-c3.css"]);
  // The entry has no stylesheet of its own; its script names the folder. The bundler's default base is the root.
  write(join(dist, "plain.html"), `<script type="module" crossorigin src="/assets/plain-e5.js"></script>`);
  expect(lazyStylesheets(join(dist, "plain.html")).map((c) => c.href)).toEqual(["/assets/chart-d4.css", "/assets/report-c3.css"]);
  // A page written by hand, its files beside it.
  write(join(dist, "src/index.html"), `<link rel="stylesheet" href="style.css"><script type="module" src="./main.ts"></script>`);
  for (const f of ["style.css", "other.css", "main.ts"]) write(join(dist, "src", f), "");
  expect(lazyStylesheets(join(dist, "src/index.html"))).toEqual([]);
});
