// A counter: a model, a message type, a pure update and a view. The smallest whole LUI program.
import { h, only, program, type Next, type VElement } from "@scriptw/lui";

type Model = { count: number; step: number };
type Msg = { kind: "inc" } | { kind: "dec" } | { kind: "step"; step: number } | { kind: "reset" };

const update = (msg: Msg, m: Model): Next<Model, Msg> => {
  switch (msg.kind) {
    case "inc": return only({ count: m.count + m.step, step: m.step });
    case "dec": return only({ count: m.count - m.step, step: m.step });
    case "step": return only({ count: m.count, step: msg.step });
    case "reset": return only({ count: 0, step: m.step });
  }
};

const stepButton = (m: Model, send: (msg: Msg) => void, step: number): VElement =>
  h("button", { class: m.step === step ? "on" : "", "aria-pressed": m.step === step ? "true" : "false",
    onClick: () => send({ kind: "step", step }) }, `×${step}`, step);

const view = (m: Model, send: (msg: Msg) => void): VElement =>
  h("main", { class: "counter" }, [
    h("h1", null, "Counter"),
    h("p", { class: "row" }, [
      h("button", { "aria-label": "decrement", onClick: () => send({ kind: "dec" }) }, "−"),
      h("output", { "data-id": "count" }, String(m.count)),
      h("button", { "aria-label": "increment", onClick: () => send({ kind: "inc" }) }, "+"),
    ]),
    h("p", { class: "row steps" }, [1, 5, 10].map((step) => stepButton(m, send, step))),
    h("p", null, h("button", { disabled: m.count === 0, onClick: () => send({ kind: "reset" }) }, "Reset")),
  ]);

program<Model, Msg>({ init: only({ count: 0, step: 1 }), update, view, name: "counter" }, document.getElementById("app")!);
