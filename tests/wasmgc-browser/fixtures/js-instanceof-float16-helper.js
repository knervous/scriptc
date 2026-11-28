// A buffer's element type picked by instanceof, a renderer's way: Float16Array only where the engine has it.
export function glType(array) {
  if (array instanceof Float32Array) return "FLOAT";
  else if (typeof Float16Array !== "undefined" && array instanceof Float16Array) return "HALF_FLOAT";
  else if (array instanceof Uint16Array) return "UNSIGNED_SHORT";
  else if (array instanceof Uint8Array) return "UNSIGNED_BYTE";
  return "unknown";
}
