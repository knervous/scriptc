/* orders.js: orders and the desk that takes them. An order is placed through a node-style callback; the desk reserves
 * stock when the hub says an order was placed, and notes when stock runs low. */
import * as util from "./util.js";
import Registry from "./registry.js";

var nextOrderId = 1000;
var coupons = new Registry("coupons").register({ SPRING10: 10, BULB5: 5, "FRIENDS-AND-FAMILY": 15 }).alias("FAF", "friends-and-family");

function Order(customer) {
  this.id = "ord-" + (nextOrderId++);
  this.customer = customer;   // a name, or { name, account } for trade customers
  this.lines = [];
  this.status = "open";
  this.discount = 0;          // percent off
}
/** addLine(sku), addLine(sku, 2), addLine(sku, "3") or addLine(sku, qty, note). */
Order.prototype.addLine = function (sku, qty, note) {
  if (qty === undefined) qty = 1;
  qty = util.toNumber(qty, 1);
  for (var i = 0; i < this.lines.length; i++) {
    if (this.lines[i].sku === sku) { this.lines[i].qty += qty; return this.lines[i]; }
  }
  var line = { sku: sku, qty: qty, note: note || "" };
  this.lines.push(line);
  return line;
};
Order.prototype.total = function (catalogue) {
  var sum = 0;
  for (var i = 0; i < this.lines.length; i++) {
    var plant = catalogue.find(this.lines[i].sku);
    if (plant) sum += plant.price * this.lines[i].qty;
  }
  return Math.round(sum * (100 - this.discount) / 100);
};
Order.prototype.customerName = function () {
  return typeof this.customer === "string" ? this.customer : this.customer.name + " #" + this.customer.account;
};

/** options: { lowStock, currency }, each optional. */
function Desk(catalogue, events, options) {
  this.catalogue = catalogue;
  this.events = events;
  this.options = util.extend({}, { lowStock: 3, currency: "EUR" }, options);
  this.orders = {};           // order id -> Order
  this.log = [];
  var self = this;
  events.on("order:placed", function (order) { self.reserve(order); });
  events.on("stock:low", function (sku, left) { self.note("low stock", sku, left); });
}
/** note(a, b, c, ...): one log line, the arguments joined by spaces. */
Desk.prototype.note = function () {
  var msg = Array.prototype.join.call(arguments, " ");
  this.log.push(msg);
  return msg;
};
Desk.prototype.open = function (customer) {
  var order = new Order(customer);
  this.orders[order.id] = order;
  return order;
};
Desk.prototype.applyCoupon = function (orderId, code) {
  var order = this.orders[orderId];
  if (!order) return false;
  var pct = coupons.lookup(code);
  if (pct === undefined) { this.note("bad coupon", code, "on", orderId); return false; }
  order.discount = pct;
  return true;
};
/** place(id, done): done(error, null) or done(null, { id, total }). */
Desk.prototype.place = function (orderId, done) {
  var order = this.orders[orderId];
  var self = this;
  if (!order || order.status !== "open") {
    if (done) done(new Error("cannot place " + orderId), null);
    return;
  }
  var missing = [];
  order.lines.forEach(function (line) {
    var plant = self.catalogue.find(line.sku);
    if (!plant || plant.stock < line.qty) missing.push(line.sku);
  });
  if (missing.length) {
    this.note("short", orderId, missing.join(","));
    if (done) done(new Error("short: " + missing.join(", ")), null);
    return;
  }
  order.status = "placed";
  this.events.emit("order:placed", order);
  if (done) done(null, { id: order.id, total: order.total(this.catalogue) });
};
Desk.prototype.reserve = function (order) {
  for (var i = 0; i < order.lines.length; i++) {
    var plant = this.catalogue.find(order.lines[i].sku);
    plant.stock -= order.lines[i].qty;
    if (plant.stock < this.options.lowStock) this.events.emit("stock:low", plant.sku, plant.stock);
  }
};
Desk.prototype.summary = function () {
  var byStatus = {};
  var revenue = 0;
  for (var id in this.orders) {
    var o = this.orders[id];
    byStatus[o.status] = (byStatus[o.status] || 0) + 1;
    if (o.status === "placed") revenue += o.total(this.catalogue);
  }
  return { orders: byStatus, revenue: revenue, events: this.events.fired, notes: this.log.length, coupons: coupons.describe() };
};

export { Order, Desk };
