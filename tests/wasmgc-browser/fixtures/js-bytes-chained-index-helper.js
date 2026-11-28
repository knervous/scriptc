// Vertex flags marked by a chained assignment through untyped indices, a mesh tool's way.
export function mark(count, triangles) {
  const used = new Uint8Array(count);
  function handleTriangle(a, b, c) { used[a] = used[b] = used[c] = 1; }
  for (const t of triangles) handleTriangle(t[0], t[1], t[2]);
  const weights = new Float32Array(count);
  let last = 0;
  for (const t of triangles) last = weights[t[0]] = weights[t[2]] = t[1] / 2;
  return `${Array.from(used).join("")} ${Array.from(weights).join(",")} ${last}`;
}
