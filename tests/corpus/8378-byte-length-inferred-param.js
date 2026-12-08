// Buffer.byteLength over an untyped JavaScript parameter that call sites fill with strings, a Buffer and a
// Uint8Array (a protocol writer's `str(x)` sizing what it writes): strings count their UTF-8 bytes, bytes their length.
const writer = {
  total: 0,
  str(x) {
    const length = Buffer.byteLength(x)
    writer.total += length
    return writer
  },
}

writer.str('plain').str('héllo ☃').str('')
console.log(writer.total)
writer.str(Buffer.from('abc')).str(new Uint8Array(7))
console.log(writer.total)
try {
  writer.str(42)
} catch (e) {
  console.log(e.name, e.code)
}
