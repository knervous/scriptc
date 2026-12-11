// A subclass assigns its own value over a static method its base declares (@dnd-kit's plugins:
// `_AutoScroller.configure = configurator(_AutoScroller)` over Plugin's `static configure`). The subclass's own value
// answers on the subclass, the base keeps its method, and another subclass still inherits the base's.
function configure(plugin, options) {
  return { plugin: plugin.name, options };
}
function configurator(plugin) {
  return (options) => ({ plugin: plugin.name, options, own: true });
}
var Plugin = class {
  static configure(options) {
    return configure(this, options);
  }
};
var _AutoScroller = class _AutoScroller extends Plugin {};
_AutoScroller.configure = configurator(_AutoScroller);
var AutoScroller = _AutoScroller;
class Cursor extends Plugin {}
console.log(JSON.stringify(AutoScroller.configure({ a: 1 })), JSON.stringify(Cursor.configure({ b: 2 })));
console.log(JSON.stringify(Plugin.configure({ c: 3 })), Object.hasOwn(AutoScroller, "configure"), Object.hasOwn(Cursor, "configure"));
const plugins = [AutoScroller, Cursor];
console.log(plugins.map((p) => p.configure({}).own === true).join(","));
