// out[o..o+16) = x[xo..xo+16) * y[yo..yo+16), column-major; x is read first, each column of y before the same column of out.
export function mulInto(out, o, x, xo, y, yo) {
  const x0 = x[xo], x1 = x[xo + 1], x2 = x[xo + 2], x3 = x[xo + 3];
  const x4 = x[xo + 4], x5 = x[xo + 5], x6 = x[xo + 6], x7 = x[xo + 7];
  const x8 = x[xo + 8], x9 = x[xo + 9], x10 = x[xo + 10], x11 = x[xo + 11];
  const x12 = x[xo + 12], x13 = x[xo + 13], x14 = x[xo + 14], x15 = x[xo + 15];
  for (let c = 0; c < 16; c += 4) {
    const y0 = y[yo + c], y1 = y[yo + c + 1], y2 = y[yo + c + 2], y3 = y[yo + c + 3];
    out[o + c] = x0 * y0 + x4 * y1 + x8 * y2 + x12 * y3;
    out[o + c + 1] = x1 * y0 + x5 * y1 + x9 * y2 + x13 * y3;
    out[o + c + 2] = x2 * y0 + x6 * y1 + x10 * y2 + x14 * y3;
    out[o + c + 3] = x3 * y0 + x7 * y1 + x11 * y2 + x15 * y3;
  }
}

// World matrices of a node chain: each node's local matrix after its parent's world matrix (a parent comes first).
export function chain(world, local, parents) {
  for (let n = 0; n < parents.length; n++) {
    const p = parents[n];
    if (p < 0) for (let k = 0; k < 16; k++) world[n * 16 + k] = local[n * 16 + k];
    else mulInto(world, n * 16, world, p * 16, local, n * 16);
  }
}
