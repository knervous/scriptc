// The scenarios run.mjs drives on both sides. Steps are `<verb>[:<arg>]@<ms>` from the page's load, in page pixels of
// todometer's 800x600 window: click:x,y, type:text, key:Name, clicktext:text, select:x,y,index (a drop-down's option),
// wheel:x,y,notches (positive: the page scrolls down), ldown/move/lup:x,y (a drag), closebutton (the window's close
// button), reopen (a click on the Dock icon). `at` is when the page and the user data are read. `events` keeps the
// printed events of these kinds (notification, shell, clipboard, window, POST). `contains` checks the page shows these
// texts (paths with <dir> for the scenario's folder).
const add = (t, text) => [`click:205,224@${t}ms`, `type:${text}@${t + 200}ms`, `key:Return@${t + 200 + 50 * text.length}ms`];
const two = [["Buy milk", "pending"], ["Walk dog", "pending"]];
const three = [["Old pending", "pending"], ["Old paused", "paused"], ["Old done", "completed"]];
const menu = (t) => `click:400,441@${t}ms`;

export const scenarios = [
  { name: "add", what: "add two items", at: 4000, steps: [...add(1500, "Buy milk"), ...add(2600, "Walk dog")] },
  { name: "complete-pause", what: "complete one item, pause another (Later)", seed: two, at: 3200, steps: ["click:638,304@1500", "click:600,304@2200"] },
  { name: "edit-delete", what: "edit an item's text, delete another", seed: two, at: 3600,
    steps: ["click:345,304@1500", "key:End@1800", "type: now@1900", "key:Return@2300", "click:565,384@2800"] },
  { name: "keyboard", what: "Tab to an item, Enter to edit and commit, Tab to pause, Enter", seed: three, at: 5600,
    steps: ["click:205,224@1500", "key:Tab@1800", "key:Tab@2000", "key:Tab@2200", "key:Return@2500", "key:End@2800", "type: edited@3000",
      "key:Return@3600", "key:Tab@4000", "key:Tab@4200", "key:Tab@4400", "key:Return@4700"] },
  { name: "reset-progress", what: "complete and pause, then reset progress", at: 5200,
    steps: [...add(1500, "Buy milk"), ...add(2600, "Walk dog"), "click:638,304@3600", "click:600,304@4000", "click:430,562@4500"] },
  { name: "settings", what: "the example notification and two settings, kept in config.json", at: 4000, events: ["notification"],
    steps: [menu(1500), "click:395,340@2200", "click:617,253@2600", "click:617,590@3000", "key:Escape@3400"] },
  { name: "reminder-select", what: "choose a reminder frequency, kept in config.json", at: 3600, steps: [menu(1500), "select:558,297,1@2600"] },
  { name: "vault-move", what: "move the data vault to a new folder", vaults: { vault: null }, dialog: { paths: ["vault"] }, at: 4400,
    contains: ["<dir>/vault"], steps: [menu(1500), "click:594,445@2800"] },
  { name: "vault-merge", what: "merge into an existing vault", vaults: { vault: three }, dialog: { paths: ["vault"], button: 1 }, at: 5000,
    steps: [menu(1500), "click:594,445@2800", "key:Escape@4000"] },
  { name: "vault-reveal-reset", what: "reveal the vault, move it, reveal, reset (it fails as Electron's does), reveal", vaults: { vault: null },
    dialog: { paths: ["vault"] }, at: 6400, events: ["shell"],
    steps: [menu(1500), "click:594,445@2800", "click:309,445@3800", "click:608,445@4600", "click:309,445@5600"] },
  { name: "copy-list", what: "copy the list (the clipboard's text)", config: { showCopyButton: true }, seed: three, at: 2600,
    events: ["clipboard"], contains: ["copied!"], steps: ["clicktext:copy list@1500"] },
  { name: "mcp", what: "the MCP configuration names the token and the server script", config: { apiEnabled: true, apiToken: "t-scenarios" },
    at: 3200, contains: ['"TODOMETER_API_TOKEN": "t-scenarios"', "mcp/index.mjs"], steps: ["clicktext:menu@1300", "clicktext:MCP configuration@2300"] },
  { name: "api", what: "add an item through the local API (POST with a JSON body)", config: { apiEnabled: true, apiToken: "t-scenarios" },
    at: 4500, events: ["POST"], steps: [],
    during: [{ after: 3000, url: "http://127.0.0.1:19747/api/items", method: "POST", headers: { authorization: "Bearer t-scenarios", "content-type": "application/json" }, body: '{"text":"From the API"}' }] },
  { name: "protocol", what: "a todometer:// URL through a second instance", at: 5000, steps: [],
    during: [{ after: 3000, args: ["todometer://add?text=From%20URL"] }] },
  { name: "close-to-hide", what: "the close button hides the window, a Dock click shows it", at: 3600, events: ["window"],
    steps: ["closebutton@2000", "reopen@2600"] },
  { name: "docs-link", what: "the API documentation link opens the docs (Electron: a second window; native: the default browser)",
    config: { apiEnabled: true, apiToken: "t-scenarios" }, at: 3400, events: ["shell"],
    steps: ["clicktext:menu@1300", "wheel:400,400,10@2000", "clicktext:API Documentation@2600"] },
];

/** A step's verb, argument and time (`@<ms>`, with or without "ms"). */
function parse(step) {
  const m = /^(\w+)(?::(.*))?@(\d+)(?:ms)?$/.exec(step);
  if (!m) throw new Error(`todometer scenarios: ${step} is no <verb>[:<arg>]@<ms> step`);
  return { verb: m[1], a: m[2], t: Number(m[3]), at: (verb, a, t) => `${verb}${a === undefined ? "" : `:${a}`}@${t}ms` };
}

/** A scenario's steps as SCRIPTC_HOST_INJECT takes them: typed text a key at a time, a drop-down's option answered
 * (choose) before its press. */
export function nativeSteps(steps) {
  return steps.flatMap((step) => {
    const { verb, a, t, at } = parse(step);
    if (verb === "type") return [...a].map((ch, i) => at("key", ch === " " ? "Space" : ch, t + 40 * i));
    if (verb === "key") return [at("key", a === "Return" ? "Enter" : a, t)];
    if (verb === "select") { const [x, y, i] = a.split(","); return [at("choose", i, t - 100), at("click", `${x},${y}`, t)]; }
    return [at(verb, a, t)];
  });
}

/** The same steps for hidden-electron.cjs (a drop-down's option set on the select itself). */
export function electronSteps(steps) {
  return steps.map((step) => {
    const { verb, a, t, at } = parse(step);
    return verb === "select" ? at("choose", a.split(",")[2], t) : at(verb, a, t);
  });
}
