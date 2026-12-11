/* main.js: one day at the desk. Wires the hub, the catalogue and the desk together, takes a few orders (one too big,
 * one with a bad coupon, one placed twice), imports a price list, and prints the day. Then the season: a year of
 * generated orders, the same every run, and its totals. */
import EventHub from "./events.js";
import * as catalogue from "./catalogue.js";
import { Desk } from "./orders.js";
import { money } from "./util.js";
import * as util from "./util.js";

var VERSION = "1.4.2";

function stockUp(shop) {
  var Plant = catalogue.Plant, Seedling = catalogue.Seedling;
  shop.add(new Plant("RO-01", "Climbing rose", 1250, { stock: 8, zone: 6, tags: ["sun", "climber"] }));
  shop.add(new Plant("FE-02", "Lady fern", "890", { stock: "5", zone: "4a", tags: ["shade"] }));
  shop.add(new Plant("HO-03", "Hosta 'Halcyon'", 1475, { stock: 4, zone: 3, tags: ["shade", "border"] }));
  shop.add(new Plant("LA-04", "Lavender", 699, { stock: 20, zone: "5b", tags: ["sun", "scent"] }));
  shop.add(new Seedling("TO-05", "Tomato 'Moneymaker'", 250, { stock: 30, weeks: 5 }));
  shop.add(new Seedling("BA-06", "Basil", "199", { stock: "12", weeks: "4", tags: ["scent"] }));
  shop.add(new Plant("OL-07", "Olive tree", 8900, { stock: 2, zone: "8" }));
}

function day() {
  var events = new EventHub();
  var added = [];
  events.on("catalogue:add", function (sku) { added.push(sku); });

  var shop = new catalogue.Catalogue(events);
  stockUp(shop);
  var desk = new Desk(shop, events, { lowStock: 4 });
  var receipts = [];
  var done = function (err, receipt) {
    if (err) desk.note("failed:", err.message);
    else receipts.push(receipt.id + " " + money(receipt.total, desk.options.currency));
  };

  var a = desk.open("Ana");
  a.addLine("RO-01");
  a.addLine("LA-04", 3);
  a.addLine("LA-04", "2", "for the path");
  desk.applyCoupon(a.id, "spring10");
  desk.place(a.id, done);

  var b = desk.open({ name: "Brook Gardens", account: 4471 });
  b.addLine("OL-07", 3);
  desk.place(b.id, done);
  b.lines[0].qty = 1;
  desk.applyCoupon(b.id, "NOPE");
  desk.place(b.id, done);

  var c = desk.open("Cy");
  c.addLine("HO-03", 2);
  c.addLine("FE-02", "3");
  desk.applyCoupon(c.id, "faf");
  events.once("order:placed", function (order) { desk.note("first shade order", order.id, "for", order.customerName()); });
  desk.place(c.id, done);
  desk.place(c.id, done);

  var changed = shop.importPrices("RO-01;1300\nLA-04;699\nXX-99;100\nBA-06;219");
  var shade = shop.search("tag:shade").map(function (p) { return p.label(); });
  var cheap = shop.search({ maxPrice: 900, zone: 5 }).length;
  var seedlings = shop.search(function (p) { return p instanceof catalogue.Seedling; }).map(function (p) { return p.label(); });
  events.off("catalogue:add");

  console.log("desk " + VERSION + ": " + added.length + " plants added, " + changed + " prices changed");
  console.log(shop.report());
  console.log("hardy in zone 5:\n" + shop.report("5"));
  console.log("shade: " + shade.join("; "));
  console.log("seedlings: " + seedlings.join("; ") + "; " + cheap + " under " + money(900) + " for zone 5");
  console.log("receipts: " + receipts.join(", ") + " for " + b.customerName() + " and others");
  console.log("log:\n  " + desk.log.join("\n  "));
  console.log(JSON.stringify(desk.summary()));
}

/** A season at the desk: `days` days of generated orders (a seeded generator, so every run is the same season),
 * restocking what runs low and repricing weekly. Answers its totals. */
function season(days, seed) {
  var state = seed;
  function next(n) {
    state = (state * 1103515245 + 12345) % 2147483648;
    return Math.floor(state / 65536) % n;
  }
  var events = new EventHub();
  var shop = new catalogue.Catalogue(events);
  stockUp(shop);
  var skus = Object.keys(shop.items).sort();
  var desk = new Desk(shop, events, { lowStock: 6 });
  events.on("stock:low", function (sku, left) { shop.find(sku).stock = left + 40; });
  var codes = ["SPRING10", "bulb5", "faf", "NOPE", "spring10"];
  var totals = { placed: 0, failed: 0, revenue: 0, weekly: 0 };
  var done = function (err, receipt) {
    if (err) totals.failed++;
    else { totals.placed++; totals.revenue += receipt.total; }
  };
  for (var d = 0; d < days; d++) {
    var count = 6 + next(8);
    for (var k = 0; k < count; k++) {
      var who = next(5) === 0 ? { name: "Trade " + next(40), account: 1000 + next(9000) } : "walk-in " + next(300);
      var order = desk.open(who);
      var lines = 1 + next(4);
      for (var l = 0; l < lines; l++) order.addLine(skus[next(skus.length)], next(3) === 0 ? String(1 + next(5)) : 1 + next(5));
      if (next(4) === 0) desk.applyCoupon(order.id, codes[next(codes.length)]);
      desk.place(order.id, done);
    }
    if (d % 7 === 6) {
      var prices = skus.map(function (sku, i) { return sku + ";" + (shop.find(sku).price + ((d + i) % 3) - 1); });
      shop.importPrices(prices.join("\n"));
      totals.weekly += desk.summary().revenue % 9973;
    }
  }
  var stock = 0;
  shop.each(function (p) { stock += p.stock; });
  return util.extend(totals, { stock: stock, notes: desk.log.length, shade: shop.search("tag:shade").length });
}

day();
var year = season(365, 2011);
console.log("season: " + year.placed + " placed, " + year.failed + " failed, " + util.money(year.revenue) +
  ", weekly check " + year.weekly + ", stock " + year.stock + ", " + year.notes + " notes, " + year.shade + " shade plants");
