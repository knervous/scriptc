let count = 0;
function bump(by) { count += by; return count; }
async function later() { count += 100; return "done"; }
export async function run(out) {
  const handlers = { onClick: () => void bump(1), onKey: () => void later() };
  const a = handlers.onClick();
  const b = handlers.onKey();
  const c = void bump(10);
  out(`${String(a)} ${String(b)} ${String(c)} ${c === undefined} ${count}`);
  const list = [1, 2].map((n) => void bump(n));
  out(`${list.length} ${String(list[0])} ${count}`);
}
