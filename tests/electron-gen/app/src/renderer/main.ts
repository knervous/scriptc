// The page: a module script, deferred, as Vite writes one.
import { copied } from "@page/copied";
import { reflected } from "@page/reflected";
import { handled } from "@page/handled";
import { label, topLetters } from "@page/letters";
import { stored } from "@page/stored";
import { untyped } from "@page/untyped";
import { fail, schema } from "egen-schema";
import "../shared/early";

window.egen.ticks();
// A module script runs after the stylesheets the page's head links (a missing one included).
const styledAtStart = getComputedStyle(document.body).marginTop;
const input = document.getElementById("text") as HTMLTextAreaElement;
const out = document.getElementById("out") as HTMLElement;

async function update(): Promise<string> {
  const text = input.value;
  const [score, counts, longest] = await Promise.all([window.egen.score(text), window.egen.letters(text), window.egen.words(text)]);
  const top = topLetters(counts, 3);
  out.textContent = `score ${score} · longest ${longest.join(", ")} · ${label("top", top !== "" && "letters", { hidden: true }, null)} ${top}`;
  return out.textContent;
}

input.addEventListener("input", () => { void update(); });

// The page's own navigation, as a router does it: pushState to another path, to a fragment and to another host (refused,
// but for a file: page, which Electron gives universal access), where the page is after each, then back with popstate to
// where it was.
async function navigated(): Promise<string> {
  const start = location.href;
  const push = (url: string): string => {
    try {
      history.pushState(null, "", url);
      return `${location.pathname.split("/").pop()}${location.search}${location.hash}`;
    } catch (e) {
      return (e as Error).name;
    }
  };
  const went = [push("/other?q=1#top"), push("#part"), push("egen://elsewhere/elsewhere")];
  const popped: string[] = [];
  while (location.href !== start) {
    const pop = new Promise<string>((done) => { window.addEventListener("popstate", (e) => done(e.type), { once: true }); });
    history.back();
    popped.push(await pop);
  }
  localStorage.setItem("egen", "kept");
  const url = new URL("/x", location.protocol === "file:" ? "https://example.invalid:8443" : location.href);
  return [location.origin, window.origin, url.origin, ...went, ...popped, String(location.href === start), localStorage.getItem("egen")].join(" ");
}

// A worker of the page's, where the page is native (Electron's page has no compiled workers): it reads what the page
// stored and fetches from the main process's handler.
function helped(): Promise<string> {
  return new Promise((done) => {
    const request = indexedDB.open("egen shared", 1);
    request.onupgradeneeded = () => { request.result.createObjectStore("kv").put("page", "from"); };
    request.onsuccess = () => {
      const worker = new Worker(new URL("./page-worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = (event: MessageEvent<string>) => { worker.terminate(); done(event.data); };
      worker.postMessage("egen shared");
    };
  });
}

window.smoke = async () => {
  input.value = "Electron apps ship their business logic compiled, every layer of it";
  const shown = await update();
  // The main process's egen: handler answers this fetch.
  const echo = await fetch("egen://echo/path?q=1", { method: "POST", body: JSON.stringify({ n: 2 }) });
  const answer = `${echo.status} ${echo.headers.get("x-egen")} ${JSON.stringify(await echo.json())}`;
  // The window's open handler hears of this and denies it.
  const popup = window.open("https://example.invalid/popup", "_blank") === null;
  // The page's stylesheet applied (served by the handler for a page loaded from egen:), and where the page is.
  const styled = `${styledAtStart} ${getComputedStyle(document.body).marginTop}`;
  // A package's error class picks its base at run time: what it throws is still an Error here.
  const told = (error: unknown): string => error instanceof Error ? error.message : "no error";
  let failed = "";
  try { fail("late"); } catch (error) { failed = `${error instanceof Error} ${(error as Error).message} ${told(error)}`; }
  failed += ` ${await Promise.reject(new Error("plain")).then(() => "", told)} ${await (async () => fail("later"))().then(() => "", told)}`;
  return { shown, versions: window.egen.versions, ua: navigator.userAgent, answer, popup, styled, untyped: untyped(), schema: `${schema()} ${failed}`, handled: await handled(), location: location.href, navigated: await navigated(), stored: await stored(), copied: await copied(), reflected: reflected(), helped: navigator.userAgent.includes("EgenNative/") ? await helped() : "" };
};
window.smokeReady = true;
export {};
