// @window 320x240
/// <reference path="./lib/gpu-stream.d.ts" />
// HTML-in-Canvas's drawElementImageToTexture through the page GPU stream (scriptc:gpu-stream, op DRAW_ELEMENT_IMAGE),
// several in a row, read back by copying each texture into a buffer: each texture holds its own element's image and
// nothing of a neighbour's (`a` has a 40px spread shadow, which falls outside its own box), and a texture drawn twice
// holds the later element. As a browser paints them: A all red, B all green, C all yellow.
import { addressOf, attach, elementId, flush, ticket } from "scriptc:gpu-stream";

const TICKETS = 8;
const LIMITS = 64;
const MESSAGE_BYTES = 256;
const TICKETS_AT = 0;
const LIMITS_AT = TICKETS_AT + TICKETS * 16;
const LOST_AT = LIMITS_AT + LIMITS * 8;
const MESSAGE_AT = LOST_AT + 8;
const LAYOUT_AT = MESSAGE_AT + MESSAGE_BYTES;
const TABLES_BYTES = LAYOUT_AT + 32;

// Opcodes and constants of the format (gpu-stream-format op, tables, TICKET_*).
const CREATE_BUFFER = 1, SUBMIT = 12, MAP_READ = 13, CREATE_TEXTURE = 18, COPY_TEXTURE_TO_BUFFER = 39, DRAW_ELEMENT_IMAGE = 53;
const MAP_READ_USAGE = 0x1, COPY_DST = 0x8;
const TEXTURE_COPY_SRC = 0x1, TEXTURE_COPY_DST = 0x2, TEXTURE_BINDING = 0x4;
const DIMENSION_2D = 1, RGBA8UNORM = 17;
const TICKET_PENDING = 1;
const ROW = 256;

const tables = new Uint8Array(TABLES_BYTES);
const tableWords = new Uint32Array(tables.buffer);
const base = addressOf(tables);
const layout = LAYOUT_AT >>> 2;
tableWords[layout] = base + TICKETS_AT;
tableWords[layout + 1] = TICKETS;
tableWords[layout + 2] = base + LIMITS_AT;
tableWords[layout + 3] = LIMITS;
tableWords[layout + 4] = base + LOST_AT;
tableWords[layout + 5] = base + MESSAGE_AT;
tableWords[layout + 6] = MESSAGE_BYTES;
tableWords[layout + 7] = 0;

const words = new Uint32Array(256);
let count = 0;
const staging = new Uint8Array(1024);
let stagingBytes = 0;
let nextId = 0;
let nextTicket = 0;

function cmd(op: number, args: number[]): void {
  words[count++] = op;
  words[count++] = args.length;
  for (const a of args) words[count++] = a;
}
/** Little-endian u32 words into the staging bytes: [offset, length]. */
function stageWords(values: number[]): number[] {
  const at = stagingBytes;
  for (const v of values) {
    staging[stagingBytes++] = v & 0xff;
    staging[stagingBytes++] = (v >>> 8) & 0xff;
    staging[stagingBytes++] = (v >>> 16) & 0xff;
    staging[stagingBytes++] = (v >>> 24) & 0xff;
  }
  return [at, values.length * 4];
}
function id(): number {
  return ++nextId;
}
function takeTicket(data: Uint8Array): number {
  const t = nextTicket++;
  const slot = (TICKETS_AT + t * 16) >>> 2;
  tableWords[slot + 1] = 0;
  tableWords[slot + 2] = addressOf(data);
  tableWords[slot + 3] = data.length;
  tableWords[slot] = TICKET_PENDING;
  return t;
}
function box(css: string): HTMLElement {
  const div = document.createElement("div");
  div.style.cssText = css;
  return div;
}

async function main(): Promise<void> {
  const host = document.createElement("canvas");
  document.body.appendChild(host);
  const ok = await attach(host, tables.subarray(LAYOUT_AT, LAYOUT_AT + 32));
  console.log("attach", ok);
  if (!ok) return;

  // The elements, children of a drawable canvas (the document does not paint them).
  const drawable = document.createElement("canvas");
  drawable.setAttribute("layoutsubtree", "");
  drawable.width = 200;
  drawable.height = 100;
  const a = box("width:40px;height:30px;background:rgb(200,20,20);box-shadow:0 0 0 40px rgb(0,0,255)");
  const b = box("width:24px;height:16px;background:rgb(20,180,40)");
  const c = box("width:16px;height:16px;background:rgb(240,200,10)");
  drawable.append(a, b, c);
  document.body.appendChild(drawable);
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

  const targets = [{ name: "A", w: 40, h: 30 }, { name: "B", w: 24, h: 16 }, { name: "C", w: 16, h: 16 }].map((t) => {
    const texture = id();
    cmd(CREATE_TEXTURE, [texture, ...stageWords([t.w, t.h, 1, 1, 1, DIMENSION_2D, RGBA8UNORM, TEXTURE_COPY_SRC | TEXTURE_COPY_DST | TEXTURE_BINDING, 0])]);
    const buffer = id();
    cmd(CREATE_BUFFER, [buffer, ROW * t.h, MAP_READ_USAGE | COPY_DST]);
    return { ...t, texture, buffer };
  });
  const [ta, tb, tc] = targets;
  // One run: a into A, b into B, a into C, then c into C (the later one stays).
  cmd(DRAW_ELEMENT_IMAGE, [ta!.texture, elementId(a)]);
  cmd(DRAW_ELEMENT_IMAGE, [tb!.texture, elementId(b)]);
  cmd(DRAW_ELEMENT_IMAGE, [tc!.texture, elementId(a)]);
  cmd(DRAW_ELEMENT_IMAGE, [tc!.texture, elementId(c)]);
  for (const t of targets) cmd(COPY_TEXTURE_TO_BUFFER, [t.texture, 0, 0, 0, 0, 0, t.buffer, 0, ROW, t.h, t.w, t.h, 1]);
  cmd(SUBMIT, []);
  const reads = targets.map((t) => {
    const bytes = new Uint8Array(ROW * t.h);
    const read = takeTicket(bytes);
    cmd(MAP_READ, [read, t.buffer, 0, ROW * t.h]);
    return { t, bytes, read };
  });
  flush(new Uint8Array(words.buffer), count, staging, stagingBytes);

  for (const { t, bytes, read } of reads) {
    const status = await ticket(read);
    const px = (x: number, y: number): string => {
      const at = y * ROW + x * 4;
      return `${bytes[at]},${bytes[at + 1]},${bytes[at + 2]},${bytes[at + 3]}`;
    };
    // Every pixel the same as the corner: the texture is one colour.
    let uniform = true;
    for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) if (px(x, y) !== px(0, 0)) uniform = false;
    console.log(t.name, status, px(0, 0), px(t.w >> 1, t.h >> 1), px(t.w - 1, t.h - 1), "uniform", uniform);
  }
  console.log("lost", tableWords[LOST_AT >>> 2]);
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
