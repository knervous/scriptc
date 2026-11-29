// A write to an accessor property without a setter (defect-dyn-getter-only-write.ts).
function writeTo(target) {
  try { target.reading = 5; return "wrote"; } catch (e) { return `${e.constructor.name}: ${e.message}`; }
}

export function attempt() {
  return writeTo({ get reading() { return 3; } });
}
