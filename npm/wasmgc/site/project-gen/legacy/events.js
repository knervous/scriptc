/* events.js: a small event hub, the glue between the catalogue, the orders and the desk. */

function EventHub() {
  this.handlers = {};   // event name -> [{ fn, context, once }]
  this.fired = 0;
}

/** on(name, fn) or on(name, fn, context): `this` in fn is the context, when given. */
EventHub.prototype.on = function (name, fn, context) {
  var list = this.handlers[name] || (this.handlers[name] = []);
  list.push({ fn: fn, context: context || null, once: false });
  return this;
};

EventHub.prototype.once = function (name, fn, context) {
  this.on(name, fn, context);
  var list = this.handlers[name];
  list[list.length - 1].once = true;
  return this;
};

/** off() drops everything, off(name) one event, off(name, fn) one handler. */
EventHub.prototype.off = function (name, fn) {
  if (arguments.length === 0) { this.handlers = {}; return this; }
  var list = this.handlers[name];
  if (!list) return this;
  if (!fn) { delete this.handlers[name]; return this; }
  for (var i = list.length - 1; i >= 0; i--) if (list[i].fn === fn) list.splice(i, 1);
  return this;
};

/** emit(name, ...args): calls each handler with the rest of the arguments; answers how many ran. */
EventHub.prototype.emit = function (name) {
  var list = this.handlers[name];
  if (!list) return 0;
  var args = Array.prototype.slice.call(arguments, 1);
  var copy = list.slice();
  var called = 0;
  for (var i = 0; i < copy.length; i++) {
    var h = copy[i];
    h.fn.apply(h.context, args);
    called++;
    if (h.once) this.off(name, h.fn);
  }
  this.fired += called;
  return called;
};

export default EventHub;
