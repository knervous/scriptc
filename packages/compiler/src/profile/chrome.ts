/* A headless Chrome over the DevTools protocol's pipe transport (`--remote-debugging-pipe`): no WebSocket, no port,
 * no dependency. Chrome reads commands from fd 3 and writes replies and events to fd 4, each one JSON message ended by
 * a NUL byte. project-gen needs only a page to load, scripts to run in it, and its errors.
 *
 * The browser comes from browser.ts (SCRIPTW_CHROME, an installed Chromium-family browser, or Chrome for Testing from
 * `scriptw install-browser`): the engine the program ships to, so WasmGC, JSPI, WebGPU and layout behave as there. */
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Readable, Writable } from "node:stream";
import { resolveBrowser, type Browser, type BrowserSetting } from "./browser.js";

export interface PageError { text: string }

/** One page of a headless browser. */
export class ChromePage {
  private seq = 0;
  private pending = new Map<number, { ok: (v: any) => void; fail: (e: Error) => void }>();
  private buffer = "";
  readonly errors: PageError[] = [];
  private constructor(private proc: ChildProcess, private profileDir: string, readonly browser: Browser, private session = "") {}

  static async launch(opts: { headed?: boolean; browser?: BrowserSetting } = {}): Promise<ChromePage> {
    const browser = resolveBrowser(opts.browser);
    const dir = mkdtempSync(join(tmpdir(), "scriptw-chrome-"));
    const args = [
      // chrome-headless-shell is headless by construction; a full browser runs the new headless mode.
      ...(opts.headed || browser.headlessShell ? [] : ["--headless=new"]), "--remote-debugging-pipe", `--user-data-dir=${dir}`,
      "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--disable-background-networking",
      "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows",
      "--enable-unsafe-webgpu", "about:blank",
    ];
    const proc = spawn(browser.path, args, { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
    const page = new ChromePage(proc, dir, browser);
    (proc.stdio[4] as Readable).on("data", (chunk: Buffer) => page.receive(chunk.toString("utf8")));
    proc.on("exit", () => { for (const p of page.pending.values()) p.fail(new Error("the browser exited")); page.pending.clear(); });
    const { targetInfos } = await page.send("Target.getTargets");
    const target = (targetInfos as { type: string; targetId: string }[]).find((t) => t.type === "page");
    const targetId = target ? target.targetId : (await page.send("Target.createTarget", { url: "about:blank" })).targetId;
    page.session = (await page.send("Target.attachToTarget", { targetId, flatten: true })).sessionId;
    await page.send("Page.enable");
    await page.send("Runtime.enable");
    return page;
  }

  private receive(text: string): void {
    this.buffer += text;
    let end: number;
    while ((end = this.buffer.indexOf("\0")) >= 0) {
      const msg = JSON.parse(this.buffer.slice(0, end));
      this.buffer = this.buffer.slice(end + 1);
      if (msg.id !== undefined) {
        const p = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) p?.fail(new Error(`${msg.error.message}${msg.error.data ? `: ${msg.error.data}` : ""}`)); else p?.ok(msg.result);
      } else if (msg.method === "Runtime.exceptionThrown") {
        const d = msg.params.exceptionDetails;
        this.errors.push({ text: `${d.exception?.description ?? d.text}`.split("\n").slice(0, 4).join(" | ") });
      } else if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
        this.errors.push({ text: `console: ${msg.params.args.map((a: { value?: unknown; description?: string }) => a.value ?? a.description ?? "").join(" ").slice(0, 400)}` });
      }
    }
  }

  send(method: string, params: Record<string, unknown> = {}): Promise<any> {
    const id = ++this.seq;
    const msg = JSON.stringify({ id, method, params, ...(this.session && !method.startsWith("Target.") ? { sessionId: this.session } : {}) });
    return new Promise((ok, fail) => {
      this.pending.set(id, { ok, fail });
      (this.proc.stdio[3] as Writable).write(msg + "\0");
    });
  }

  /** Runs `source` in every document the page loads, before its own scripts. */
  async addInitScript(source: string): Promise<void> { await this.send("Page.addScriptToEvaluateOnNewDocument", { source }); }

  async goto(url: string): Promise<void> {
    const loaded = new Promise<void>((ok) => {
      const check = setInterval(async () => {
        try { if ((await this.evaluate("document.readyState")) === "complete") { clearInterval(check); ok(); } } catch { /* navigating */ }
      }, 25);
    });
    await this.send("Page.navigate", { url });
    await loaded;
  }

  /** The value of `expression` (a promise is awaited), by value. With `limitMs`, what still runs then is terminated and
   * this throws. */
  async evaluate<T = unknown>(expression: string, limitMs?: number): Promise<T> {
    const timer = limitMs === undefined ? undefined : setTimeout(() => { this.send("Runtime.terminateExecution").catch(() => {}); }, limitMs);
    let r: any;
    try { r = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); } finally { clearTimeout(timer); }
    if (r.exceptionDetails) throw new Error(`${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`.split("\n")[0]);
    return r.result.value as T;
  }

  async close(): Promise<void> {
    const exited = this.proc.exitCode !== null ? Promise.resolve() : new Promise<void>((ok) => this.proc.once("exit", () => ok()));
    try { await Promise.race([this.send("Browser.close"), new Promise((ok) => setTimeout(ok, 1000))]); } catch { /* already gone */ }
    // Chrome writes its profile directory until it exits: remove it after.
    await Promise.race([exited, new Promise((ok) => setTimeout(ok, 3000))]);
    if (this.proc.exitCode === null) { this.proc.kill("SIGKILL"); await Promise.race([exited, new Promise((ok) => setTimeout(ok, 1000))]); }
    try { rmSync(this.profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch { /* a temporary directory the system clears */ }
  }
}
