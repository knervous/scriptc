// A stopwatch: subscriptions (a timer while running, keys anywhere in the page), a delayed message (a notice that
// clears itself), and `lazy` for the laps, which do not change while the time ticks.
import { delay, every, h, keyDown, lazy, LazyMemory, only, program, withCmds, type Next, type Sub, type VElement } from "@scriptw/lui";

type Lap = { n: number; ms: number };
type Laps = { list: Lap[] };
type Model = { running: boolean; elapsed: number; last: number; laps: Laps; notice: string; noticeSerial: number };
type Msg =
  | { kind: "tick"; now: number }
  | { kind: "toggle" }
  | { kind: "lap" }
  | { kind: "reset" }
  | { kind: "clearNotice"; serial: number };

const TICK_MS = 50;

const time = (ms: number): string => {
  const s = Math.floor(ms / 1000), tenths = Math.floor((ms % 1000) / 100);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}.${tenths}`;
};

function update(msg: Msg, m: Model): Next<Model, Msg> {
  switch (msg.kind) {
    case "tick": {
      const elapsed = m.last === 0 ? m.elapsed : m.elapsed + (msg.now - m.last);
      return only({ running: m.running, elapsed, last: msg.now, laps: m.laps, notice: m.notice, noticeSerial: m.noticeSerial });
    }
    case "toggle": return only({ running: !m.running, elapsed: m.elapsed, last: 0, laps: m.laps, notice: m.notice, noticeSerial: m.noticeSerial });
    case "lap": {
      // A new Laps object only when the laps change: `lazy` keeps their subtree while it is the same object.
      const laps = { list: [...m.laps.list, { n: m.laps.list.length + 1, ms: m.elapsed }] };
      const serial = m.noticeSerial + 1;
      return withCmds({ running: m.running, elapsed: m.elapsed, last: m.last, laps, notice: `Lap ${laps.list.length} saved`, noticeSerial: serial },
        [delay<Msg>(1500, { kind: "clearNotice", serial })]);
    }
    case "reset": return only({ running: false, elapsed: 0, last: 0, laps: { list: [] }, notice: "", noticeSerial: m.noticeSerial });
    // A newer notice has its own serial, so an older one's timer does not clear it.
    case "clearNotice": return msg.serial === m.noticeSerial
      ? only({ running: m.running, elapsed: m.elapsed, last: m.last, laps: m.laps, notice: "", noticeSerial: m.noticeSerial }) : only(m);
  }
}

const lapsView = (laps: Laps): VElement =>
  h("ol", { class: "laps" }, laps.list.map((lap) => h("li", null, `Lap ${lap.n}: ${time(lap.ms)}`, lap.n)));

const memory = new LazyMemory();

function view(m: Model, send: (msg: Msg) => void): VElement {
  const v = h("main", { class: "clock" }, [
    h("h1", null, "Stopwatch"),
    h("output", { "data-id": "time" }, time(m.elapsed)),
    h("p", { class: "row" }, [
      h("button", { onClick: () => send({ kind: "toggle" }) }, m.running ? "Pause" : "Start"),
      h("button", { onClick: () => send({ kind: "lap" }) }, "Lap"),
      h("button", { onClick: () => send({ kind: "reset" }) }, "Reset"),
    ]),
    h("p", { class: "hint" }, "Keys: P starts and pauses, L saves a lap, Escape resets."),
    h("section", null, lazy(1, m.laps, lapsView, memory)),
    h("p", { class: "notice", role: "status", attrs: [{ name: "aria-live", value: "polite" }] }, m.notice),
  ]);
  memory.swap();
  return v;
}

const subscriptions = (m: Model): readonly Sub<Msg>[] => [
  ...(m.running ? [every<Msg>(TICK_MS, (now) => ({ kind: "tick", now }))] : []),
  // Not space: on a focused button it would also click it.
  keyDown<Msg>("p", { kind: "toggle" }),
  keyDown<Msg>("l", { kind: "lap" }),
  keyDown<Msg>("Escape", { kind: "reset" }),
];

program<Model, Msg>({
  init: only({ running: false, elapsed: 0, last: 0, laps: { list: [] }, notice: "", noticeSerial: 0 }),
  update, view, subscriptions, name: "clock",
}, document.getElementById("app")!);
