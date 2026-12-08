import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { gzipSync } from "node:zlib";
import { expect, test } from "vitest";
import { declarationsIn, matchingTypes, publishedTypes, typesName } from "./published-types.js";

function tarball(files: Record<string, string>): Buffer {
  const blocks: Buffer[] = [];
  for (const [name, text] of Object.entries(files)) {
    const head = Buffer.alloc(512), body = Buffer.from(text);
    head.write(name, 0); head.write(body.length.toString(8).padStart(11, "0"), 124); head.write("0", 156);
    blocks.push(head, body, Buffer.alloc((512 - (body.length % 512)) % 512));
  }
  return gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]));
}

test("the @types version for an installed version", () => {
  expect(typesName("@scope/name")).toBe("@types/scope__name");
  expect(matchingTypes("0.187.2", ["0.186.0", "0.187.0", "0.187.1", "0.188.0"])).toBe("0.187.1");
  expect(matchingTypes("4.17.21", ["3.10.9", "4.14.202", "4.17.7", "5.0.0"])).toBe("4.17.7");
  expect(matchingTypes("4.18.0", ["4.17.7"])).toBe("4.17.7");
  expect(matchingTypes("2.0.0", ["1.9.0", "3.0.0"])).toBe(null);
});

test("only declarations are unpacked, and none outside the package", () => {
  const files = declarationsIn(tarball({ "pkg/package.json": "{}", "pkg/src/a.d.ts": "export {};", "pkg/run.js": "x", "pkg/../../up.d.ts": "x", "pkg/b.d.cts": "y" }));
  expect([...files.keys()]).toEqual(["package.json", "src/a.d.ts", "b.d.cts"]);
});

test("a package's own types, an installed twin, npm's twin, and a private package", async () => {
  const root = mkdtempSync(join(tmpdir(), "scriptw-types-")), cache = join(root, "cache"), asked: string[] = [], lines: string[] = [];
  const put = (path: string, json: object): void => { const f = join(root, "node_modules", path, "package.json"); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, JSON.stringify(json)); };
  put("own", { version: "1.0.0", types: "index.d.ts" });
  put("twinned", { version: "1.0.0" });
  put("@types/twinned", { version: "1.0.3" });
  put("bare", { version: "2.1.0" });
  put("damaged", { version: "1.0.0" });
  put("secret", { version: "1.0.0", private: true });
  const good = tarball({ "bare/package.json": "{}", "bare/index.d.ts": "export function f(a: number): void;" });
  const entry = (name: string) => ({ versions: {
    "2.1.4": { dist: { tarball: `https://registry.npmjs.org/${name}.tgz`, integrity: `sha512-${createHash("sha512").update(good).digest("base64")}` } },
    "1.0.0": { dist: { tarball: `https://registry.npmjs.org/${name}.tgz`, integrity: "sha512-AAAA" } },
    "2.1.9": { deprecated: "a stub", dist: { tarball: "x" } },
  } });
  const get = (async (url: string) => { asked.push(url); return url.endsWith(".tgz") ? new Response(good) : Response.json(entry(url.slice(url.lastIndexOf("%2f") + 3))); }) as unknown as typeof fetch;
  const found = await publishedTypes(["own", "twinned", "bare", "damaged", "secret", "absent"], root, { cache, fetch: get, log: (l) => lines.push(l) });
  expect(found.map((f) => `${f.package} ${f.from} ${f.types ?? f.why ?? ""}`)).toEqual([
    "absent none not installed", "bare npm @types/bare@2.1.4", "damaged none the download of @types/damaged@1.0.0 does not match npm's hash",
    "own package ", "secret none a private package: npm was not asked", "twinned installed @types/twinned@1.0.3",
  ]);
  expect(readFileSync(join(found[1]!.dir!, "index.d.ts"), "utf8")).toContain("f(a: number)");
  expect(asked.some((u) => /secret|own|twinned/.test(u))).toBe(false);
  expect(existsSync(join(root, "node_modules", "@types", "bare"))).toBe(false);
  // The second run reads the cache, and one without a network goes on.
  asked.length = 0;
  await publishedTypes(["bare"], root, { cache, fetch: get });
  expect(asked).toHaveLength(1);
  const away = await publishedTypes(["bare"], root, { cache, fetch: (async () => { throw new Error("offline"); }) as unknown as typeof fetch });
  expect(away[0]).toMatchObject({ from: "none", why: "npm could not be reached (offline)" });
});
