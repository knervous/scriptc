// Tabster's events: a class extending the page's CustomEvent (through a fallback for pages without one), and
// subclasses that only name their event. Instances are the page's own events: dispatchEvent delivers them, and
// listeners read `detail` and the subclass's own field.
var CustomEvent_ = typeof CustomEvent !== "undefined" ? CustomEvent : function() {};
var MoveFocusEventName = "tabster:movefocus";
var TabsterCustomEvent = class extends CustomEvent_ {
  constructor(type, detail) {
    super(type, { bubbles: true, cancelable: true, composed: true, detail });
    this.details = detail;
  }
};
var TabsterMoveFocusEvent = class extends TabsterCustomEvent {
  constructor(detail) {
    super(MoveFocusEventName, detail);
  }
};
var PlainEvent = class extends TabsterCustomEvent {};
export function run(out) {
  const target = new EventTarget();
  target.addEventListener(MoveFocusEventName, (e) => {
    out(`${e.type} ${e.detail.by} ${e.details.by} ${e.bubbles} ${e.cancelable} ${e instanceof CustomEvent} ${e instanceof TabsterCustomEvent} ${e instanceof TabsterMoveFocusEvent}`);
    e.preventDefault();
  });
  const ev = new TabsterMoveFocusEvent({ by: "tab" });
  out(`${target.dispatchEvent(ev)} ${ev.defaultPrevented} ${ev.constructor === TabsterMoveFocusEvent}`);
  const plain = new PlainEvent("x", 7);
  out(`${plain.type} ${plain.detail} ${plain.details} ${plain instanceof TabsterCustomEvent}`);
}
