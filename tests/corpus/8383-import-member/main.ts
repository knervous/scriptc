// A member read or constructed straight off an awaited import(): the import evaluates the module first.
import type { Page } from "./page.ts";
const pages: Record<string, () => Promise<Page>> = { one: async () => (await import("./page.ts")).page };
async function run(): Promise<void> {
  console.log("start");
  console.log((await pages["one"]!()).host("/"));
  console.log((await import("./page.ts")).visits, (await import("./page.ts")).define("made").host("/made"));
  console.log(new (await import("./page.ts")).Visit().at, (await import("./page.ts")).visits);
  console.log(new (await import("./other.ts")).Other().name);
  const { page } = await import("./page.ts");
  console.log(page === (await import("./page.ts")).page);
}
await run();
