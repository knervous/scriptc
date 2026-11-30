// The examples (examples/<name>/main.ts), each built three ways (examples/build.mjs: JavaScript, compiled to WasmGC with
// the DOM per call, and over the DOM stream) and driven in headless Chromium the way a person would use them. Every
// build must end in the same DOM, with no page errors.
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const { buildExample, BUILDS, HOST_DIRS } = await import(path.join(here, "../examples/build.mjs"));

type Page = {
  goto(url: string): Promise<unknown>;
  click(selector: string): Promise<void>;
  fill(selector: string, value: string): Promise<void>;
  press(selector: string, key: string): Promise<void>;
  keyboard: { press(key: string): Promise<void> };
  textContent(selector: string): Promise<string | null>;
  locator(selector: string): { allTextContents(): Promise<string[]>; count(): Promise<number> };
  waitForSelector(selector: string): Promise<unknown>;
  waitForFunction(fn: string): Promise<unknown>;
  evaluate(script: string): Promise<unknown>;
  on(event: string, listener: (x: never) => void): void;
  close(): Promise<void>;
};

let browser: { newPage(): Promise<Page>; close(): Promise<void> };
let server: http.Server;
let origin = "";
const stage = fs.mkdtempSync(path.join(os.tmpdir(), "lui-examples-"));
/** The build the server answers for `/`: one stage directory at a time. */
let current = "";

beforeAll(async () => {
  browser = await chromium.launch();
  server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    const prefix = Object.keys(HOST_DIRS).find((p) => url.pathname.startsWith(p));
    const base: string = prefix ? HOST_DIRS[prefix] : current;
    const file = path.resolve(base, decodeURIComponent(url.pathname.slice(prefix ? prefix.length : 1)));
    const found = file.startsWith(base + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile() ? file
      : prefix ? null : path.join(current, "index.html");
    if (found === null) { res.writeHead(404); res.end(); return; }
    const type = found.endsWith(".js") ? "text/javascript" : found.endsWith(".wasm") ? "application/wasm"
      : found.endsWith(".css") ? "text/css" : "text/html";
    res.writeHead(200, { "content-type": type });
    fs.createReadStream(found).pipe(res);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const addr = server.address();
  origin = `http://127.0.0.1:${typeof addr === "object" && addr !== null ? addr.port : 0}`;
}, 60000);

afterAll(async () => {
  await browser?.close();
  server?.close();
  fs.rmSync(stage, { recursive: true, force: true });
});

/** Builds `name` in `build`, opens it, runs `drive` and returns what it reports; page errors fail the test. */
async function run(name: string, build: string, drive: (page: Page) => Promise<unknown>): Promise<unknown> {
  current = path.join(stage, `${name}-${build}`);
  await buildExample(name, build, current);
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on("pageerror", ((e: Error) => errors.push(String(e))) as (x: never) => void);
  page.on("console", ((m: { type(): string; text(): string }) => { if (m.type() === "error") errors.push(m.text()); }) as (x: never) => void);
  try {
    await page.goto(`${origin}/`);
    await page.waitForSelector("main");
    return await drive(page);
  } finally {
    await page.close();
    if (errors.length) throw new Error(errors.join("\n"));
  }
}

const counter = async (page: Page) => {
  const count = async () => page.textContent('[data-id="count"]');
  const seen = [await count()];
  for (let i = 0; i < 3; i++) await page.click('[aria-label="increment"]');
  seen.push(await count());
  await page.click('button:has-text("×5")');
  await page.click('[aria-label="increment"]');
  await page.click('[aria-label="decrement"]');
  await page.click('[aria-label="decrement"]');
  seen.push(await count());
  await page.click('button:has-text("Reset")');
  seen.push(await count());
  return seen;
};

const todo = async (page: Page) => {
  await page.evaluate("localStorage.clear()");
  const items = async () => page.locator(".items li span").allTextContents();
  const seen: unknown[] = [];
  for (const text of ["milk", "eggs", "bread"]) {
    await page.fill("#draft", text);
    await page.press("#draft", "Enter");
  }
  seen.push(await items(), await page.textContent('[data-id="left"]'));
  // The field is focused again after each add (an afterCommit command), and cleared.
  seen.push(await page.evaluate("document.activeElement && document.activeElement.id"), await page.evaluate("document.getElementById('draft').value"));
  await page.click(".items li:nth-child(2) input[type=checkbox]");
  await page.click('a:has-text("Active")');
  seen.push(await items(), await page.evaluate("location.pathname"));
  await page.click('a:has-text("Done")');
  seen.push(await items());
  await page.click('a:has-text("All")');
  await page.click('button:has-text("Clear done")');
  seen.push(await items(), await page.textContent('[data-id="left"]'));
  await page.click('[aria-label="remove milk"]');
  seen.push(await items());
  // Saved: a reload reads the list back.
  await page.goto(`${origin}/`);
  await page.waitForSelector("main");
  seen.push(await items());
  return seen;
};

const clock = async (page: Page) => {
  const seen: unknown[] = [await page.textContent('[data-id="time"]')];
  await page.click('button:has-text("Start")');
  await page.waitForFunction("document.querySelector('[data-id=\"time\"]').textContent !== '0:00.0'");
  await page.keyboard.press("p");
  seen.push(await page.textContent("main button"));
  await page.keyboard.press("l");
  await page.click('button:has-text("Lap")');
  seen.push(await page.locator(".laps li").count(), (await page.textContent(".notice"))?.trim());
  // The notice clears itself (a delayed message), and only the newest one's timer clears it.
  await page.waitForFunction("document.querySelector('.notice').textContent === ''");
  await page.keyboard.press("Escape");
  seen.push(await page.textContent('[data-id="time"]'), await page.locator(".laps li").count());
  return seen;
};

const EXPECTED: Record<string, { drive: (page: Page) => Promise<unknown>; want: unknown }> = {
  counter: { drive: counter, want: ["0", "3", "-2", "0"] },
  todo: {
    drive: todo,
    want: [["milk", "eggs", "bread"], "3 left", "draft", "", ["milk", "bread"], "/active", ["eggs"], ["milk", "bread"], "2 left", ["bread"], ["bread"]],
  },
  clock: { drive: clock, want: ["0:00.0", "Start", 2, "Lap 2 saved", "0:00.0", 0] },
};

describe.each(Object.keys(EXPECTED))("the %s example", (name) => {
  test.each(BUILDS as string[])("%s", async (build) => {
    const { drive, want } = EXPECTED[name]!;
    expect(await run(name, build, drive)).toEqual(want);
  }, 180000);
});
