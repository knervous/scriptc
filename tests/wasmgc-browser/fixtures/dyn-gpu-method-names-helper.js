// Calls of WebGL / WebGPU method names on a page object (methods given to it here): the receiver, the arguments (typed
// arrays among them, which a method may change), the result, a member read through a getter, and a member that is no
// function, for each arity the compiler gives these names their own path.
export function run(page) {
  const out = [];
  const seen = (name) => function (...args) {
    out.push(`${name}(${args.map((a) => (ArrayBuffer.isView(a) ? `[${Array.from(a).join(",")}]` : String(a))).join(" ")}) this=${this === page}`);
    for (const a of args) if (a instanceof Float32Array) a[0] = -a[0];
    return name.length;
  };
  for (const name of ["uniformMatrix4fv", "uniformMatrix3fv", "uniform4fv", "uniform3fv", "drawArrays", "setBindGroup", "writeBuffer", "drawIndexed", "draw", "setPipeline", "setVertexBuffer"]) page[name] = seen(name);
  let reads = 0;
  Object.defineProperty(page, "drawElements", { get() { reads++; return seen("drawElements"); }, configurable: true });
  const m4 = new Float32Array([1, 2, 3, 4]), v3 = new Float32Array([5, 6, 7]), bytes = new Uint8Array([9, 8]);
  const results = [
    page.uniformMatrix4fv("loc", false, m4), page.uniformMatrix3fv("loc", true, new Float32Array(2)), page.uniform4fv("loc", m4), page.uniform3fv("loc", v3),
    page.drawElements(4, 36, 5123, 0), page.drawArrays(4, 0, 3),
    page.setBindGroup(0, "group"), page.setBindGroup(1, "group", [0]), page.writeBuffer("buf", 0, bytes), page.writeBuffer("buf", 4, bytes, 1), page.writeBuffer("buf", 8, m4, 0, 2),
    page.drawIndexed(6), page.drawIndexed(6, 2), page.draw(3), page.draw(3, 4), page.setPipeline("pipe"), page.setVertexBuffer(0, "vb"),
  ];
  out.push(`results ${results.join(",")} reads ${reads} m4 ${Array.from(m4).join(",")} v3 ${Array.from(v3).join(",")}`);
  page.setPipeline = 5;
  try { page.setPipeline("p"); out.push("called"); } catch (e) { out.push(e.name); }
  delete page.draw;
  try { page.draw(1); out.push("called"); } catch (e) { out.push(e.name); }
  return out.join("\n");
}
