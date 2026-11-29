// Array destructuring after the page replaced Array.prototype[Symbol.iterator].
function quad(x, y, z) { const h = x * 0.5; return [h + y, h - y, z * 2, x + y + z]; }
export function run(print) {
  const saved = Array.prototype[Symbol.iterator];
  Array.prototype[Symbol.iterator] = function () {
    const items = ["patched", this.length];
    let i = 0;
    return { next() { return i < items.length ? { value: items[i++], done: false } : { value: undefined, done: true }; } };
  };
  try {
    const [g0, g1, g2] = quad(1, 2, 3);
    print(`patched ${g0} ${g1} ${g2}`);
  } finally {
    Array.prototype[Symbol.iterator] = saved;
  }
  const [h0, h1] = quad(0, 1, 0);
  print(`restored ${h0} ${h1}`);
}
