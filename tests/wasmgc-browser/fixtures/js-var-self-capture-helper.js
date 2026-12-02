var __commonJSMin = (cb, mod) => () => (mod || cb((mod = { exports: {} }).exports, mod), mod.exports);
var require_hooks = __commonJSMin((exports) => {
  exports.useState = function useState(init) {
    let value = typeof init === "function" ? init() : init;
    return [value, function set(v) { value = v; exports.last = v; }];
  };
});
var import_hooks = require_hooks();
function useCallbackRef(initialValue, callback) {
  const [ref] = import_hooks.useState(() => ({
    value: initialValue,
    callback,
    facade: {
      get current() { return ref.value; },
      set current(value) {
        const last = ref.value;
        if (last !== value) { ref.value = value; ref.callback(value, last); }
      },
    },
  }));
  ref.callback = callback;
  return ref.facade;
}
function useMenu() {
  const handlers = {
    onEnter: (e) => { setOpen(e, { open: true }); },
    onLeave: () => { setOpen(null, { open: false }); },
  };
  let early;
  try { handlers.onLeave(); early = "ran"; } catch (e) { early = `${e instanceof ReferenceError} ${e.message}`; }
  const [open, setOpen] = import_hooks.useState(false);
  return { open, handlers, early };
}
export function run(out) {
  const seen = [];
  const r = useCallbackRef(1, (v, last) => seen.push(`${last}->${v}`));
  r.current = 2;
  r.current = 2;
  r.current = "three";
  out(`${r.current} ${seen.join(",")}`);
  const m = useMenu();
  m.handlers.onEnter("e");
  out(`${m.open} ${import_hooks.last} ${m.early}`);
}
