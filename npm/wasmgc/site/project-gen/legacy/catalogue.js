/* catalogue.js: the plants for sale, keyed by SKU. Suppliers send prices and stock as numbers or as strings, and the
 * hardiness zone as 7 or "7b", so the constructors take whichever they are given. */
import * as util from "./util.js";

/** opts: { stock, zone, tags }. */
function Plant(sku, name, priceCents, opts) {
  opts = opts || {};
  this.sku = sku;
  this.name = name;
  this.price = util.toNumber(priceCents);
  this.stock = util.toNumber(opts.stock, 0);
  this.zone = opts.zone || "any";
  this.tags = opts.tags ? opts.tags.slice() : [];
}
Plant.prototype.label = function () {
  return this.name + " (" + this.sku + ")";
};
Plant.prototype.isHardyIn = function (zone) {
  var mine = parseInt(this.zone, 10), theirs = parseInt(zone, 10);
  if (isNaN(mine)) return true;
  return theirs >= mine;
};

/** A plant sold young: opts also takes { weeks } until it is ready. */
function Seedling(sku, name, priceCents, opts) {
  Plant.call(this, sku, name, priceCents, opts);
  this.weeks = util.toNumber(opts && opts.weeks, 6);
}
Seedling.prototype = Object.create(Plant.prototype);
Seedling.prototype.constructor = Seedling;
Seedling.prototype.label = function () {
  return Plant.prototype.label.call(this) + ", " + this.weeks + " wk";
};

function Catalogue(events) {
  this.items = {};      // sku -> Plant
  this.count = 0;
  this.events = events;
}
Catalogue.prototype.add = function (plant) {
  if (!this.items[plant.sku]) this.count++;
  this.items[plant.sku] = plant;
  this.events.emit("catalogue:add", plant.sku, plant);
  return plant;
};
Catalogue.prototype.find = function (sku) {
  return Object.prototype.hasOwnProperty.call(this.items, sku) ? this.items[sku] : null;
};
/** Calls fn(plant, sku) in SKU order; fn returning false stops. */
Catalogue.prototype.each = function (fn) {
  var keys = Object.keys(this.items).sort();
  for (var i = 0; i < keys.length; i++) if (fn(this.items[keys[i]], keys[i]) === false) break;
};
/** search("tag:shade"), search("fern"), search({ maxPrice: 900, zone: 6 }) or search(fn). */
Catalogue.prototype.search = function (query) {
  var out = [];
  var test;
  if (typeof query === "function") {
    test = query;
  } else if (typeof query === "string") {
    var parts = query.split(":");
    test = parts[0] === "tag"
      ? function (p) { return p.tags.indexOf(parts[1]) >= 0; }
      : function (p) { return p.name.toLowerCase().indexOf(query.toLowerCase()) >= 0; };
  } else {
    test = function (p) {
      if (query.maxPrice !== undefined && p.price > query.maxPrice) return false;
      if (query.zone !== undefined && !p.isHardyIn(query.zone)) return false;
      return true;
    };
  }
  this.each(function (p) { if (test(p)) out.push(p); });
  return out;
};
/** A price list, one "SKU;cents" per line; answers how many prices changed. */
Catalogue.prototype.importPrices = function (text) {
  var changed = 0;
  var rows = text.split("\n");
  for (var i = 0; i < rows.length; i++) {
    var cells = rows[i].split(";");
    var plant = this.find(cells[0]);
    if (!plant || cells.length < 2) continue;
    var price = util.toNumber(cells[1], plant.price);
    if (price !== plant.price) { plant.price = price; changed++; }
  }
  return changed;
};
/** Every plant, or only those hardy in `zone` when one is given, as a fixed-width table. */
Catalogue.prototype.report = function (zone) {
  var rows = [];
  this.each(function (p, sku) {
    if (zone !== undefined && !p.isHardyIn(zone)) return;
    rows.push({ sku: sku, name: p.name, stock: p.stock, price: util.money(p.price) });
  });
  return util.table(rows, [["sku", 7], ["name", 24], ["stock", 6], ["price", 11]]);
};

export { Plant, Seedling, Catalogue };
