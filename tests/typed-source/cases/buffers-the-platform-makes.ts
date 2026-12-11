// ArrayBuffers that the platform makes (a Blob's, a Response's, a fetched data: URL's) are ordinary ArrayBuffers: views
// at an offset, DataViews, slices, writes, clones and instanceof answer as for one the program makes.
const bytes = new Uint8Array([0xa9, 3, 0, 0, 0x48, 0, 0, 0, 0x24, 0, 0, 0, 0, 0, 0x80, 0x3f]);
function show(label: string, buffer: ArrayBuffer): void {
  const all = new Uint32Array(buffer), part = new Uint32Array(buffer, 4, 2), one = new Float32Array(buffer, 12, 1);
  const view = new DataView(buffer, 4), tail = new Uint8Array(buffer.slice(8));
  console.log(label, buffer.byteLength, buffer instanceof ArrayBuffer, [...all].join(), [...part].join(), one[0], view.getUint32(0, true),
    view.getUint16(4, true), [...tail].join(), Object.prototype.toString.call(buffer));
  part[1] = 7;
  console.log(label, "written", new Uint32Array(buffer)[2], view.getUint32(4, true), new Uint8Array(buffer)[8]);
  try { new Uint32Array(buffer, 2); } catch (error) { console.log(label, "misaligned", (error as Error).name); }
  const cloned = structuredClone(buffer);
  console.log(label, "cloned", cloned instanceof ArrayBuffer, cloned === buffer, new Uint32Array(cloned, 4, 1)[0], new DataView(cloned).getUint8(0));
}
show("made", bytes.slice().buffer);
show("blob", await new Blob([bytes]).arrayBuffer());
show("response", await new Response(bytes).arrayBuffer());
const encoded = btoa(String.fromCharCode(...bytes));
show("data url", await (await fetch(`data:application/octet-stream;base64,${encoded}`)).arrayBuffer());
const copy = await new Blob([bytes]).arrayBuffer();
const first = new Uint8Array(copy);
first[0] = 1;
console.log("one buffer", new Uint16Array(copy)[0], new DataView(copy).getUint8(0));
export {};
