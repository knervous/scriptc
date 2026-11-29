// Records made by one object literal, read and written by loops nothing else reaches, then each changed under those
// sites in its own way: its keys put back in another order, a key deleted and left absent, a key deleted and written
// again, frozen, a property made read-only, data and an accessor on a new prototype, made non-extensible, sealed, a
// null prototype, a property made non-enumerable.
function item(sku, qty, price, note) { return { sku, qty, price, note }; }
function total(list) { let t = 0; for (let i = 0; i < list.length; i++) { const r = list[i], v = r.qty * r.price; if (v === v) t += v; } return t; }
function restock(list, n, out) {
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    try { r.qty = r.qty + n; } catch (e) { out.push(`restock ${i} ${e instanceof TypeError ? "TypeError" : "other"}`); }
  }
}
function tag(list, out) {
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    try { r.note = `t${i}`; } catch (e) { out.push(`tag ${i} ${e instanceof TypeError ? "TypeError" : "other"}`); }
  }
}
function lines(list) {
  const out = [];
  for (let i = 0; i < list.length; i++) { const r = list[i]; out.push(`${r.sku}/${r.qty}/${r.price}/${r.note} [${Object.keys(r).join("|")}]`); }
  return out.join("\n");
}
export function run() {
  const list = [], out = [], setterLog = [];
  for (let i = 0; i < 12; i++) list.push(item(`s${i}`, i + 1, (i % 4) + 2, i % 3 ? "plain" : "boxed"));
  for (let round = 0; round < 2; round++) { restock(list, round + 1, out); out.push(`total ${total(list)}`); }
  tag(list, out);
  out.push(lines(list));
  // Wrong at run time: the literal's objects no longer have its layout (or no longer accept its writes).
  { const r = list[0], q = r.qty; delete r.qty; delete r.sku; r.qty = q; r.sku = "s0"; }
  delete list[1].note;
  delete list[2].qty;
  Object.freeze(list[3]);
  Object.defineProperty(list[4], "qty", { writable: false });
  delete list[5].price; Object.setPrototypeOf(list[5], { price: 99 });
  delete list[6].qty; Object.setPrototypeOf(list[6], { get qty() { return 7; }, set qty(v) { setterLog.push(v); } });
  delete list[7].note; Object.preventExtensions(list[7]);
  Object.seal(list[8]);
  Object.setPrototypeOf(list[9], null);
  Object.defineProperty(list[10], "price", { enumerable: false });
  restock(list, 10, out);
  tag(list, out);
  out.push(`total ${total(list)}`);
  out.push(lines(list));
  out.push(`setter ${setterLog.join(",")}`);
  return out.join("\n");
}
